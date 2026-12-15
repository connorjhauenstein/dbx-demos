import { z } from 'zod';

export class ConfigError extends Error {
  override name = 'ConfigError';
}

export type Level = { key: string; aliases: string[] };
export type AppConfig = {
  appTitle: string;
  theme: string;
  workspaceHost: string;
  servicePrincipalId: string | null;
  workspaceIds: string[];
  levels: Level[];
  splitChain: string[];
  discountPct: number;
  tableOwnerTag: string;
  defaultLookbackDays: number;
  maxLookbackDays: number;
  cacheTtlSeconds: number;
  prewarmIntervalMinutes: number;
  prewarmAtMinute: number | null;
  authMode: 'sp' | 'obo';
  queryParams: { workspace_ids: string; levels_json: string; split_chain_json: string };
};

type Env = Record<string, string | undefined>;

// Tag keys come from customers' own tagging (e.g. "data:cost_function"): any single line up to 255 characters. Keys are
// passed to SQL as parameters and matched case-insensitively, never spliced into SQL text, so no character is unsafe.
const TAG_KEY = z.string().trim().regex(/^[^\r\n]{1,255}$/, 'tag keys are 1-255 characters on one line');
const CHAIN_ENTRY = z.string().regex(/^(tag:[^\r\n]{1,255}|client_application|executed_by)$/, 'entries must be tag:<key>, client_application or executed_by');
const WORKSPACE_IDS = z.string().trim().regex(/^(\*|\d+(\s*,\s*\d+)*)$/, 'must be "*" or comma-separated numeric workspace ids');

function check<T>(schema: z.ZodType<T>, value: unknown, name: string): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw new ConfigError(`${name}: ${r.error.issues.map((i) => `${i.path.length ? `${i.path.join('.')} ` : ''}${i.message}`).join('; ')}`);
}

function json(env: Env, name: string, fallback: string): unknown {
  const raw = env[name]?.trim() || fallback;
  try {
    return JSON.parse(raw);
  } catch {
    throw new ConfigError(`${name} is not valid JSON: ${raw}`);
  }
}

function number(env: Env, name: string, fallback: number, min: number, max: number, int = false): number {
  const raw = env[name]?.trim();
  const v = raw ? Number(raw) : fallback;
  if (!Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) {
    throw new ConfigError(`${name} must be ${int ? 'an integer' : 'a number'} between ${min} and ${max} (got "${raw}")`);
  }
  return v;
}

const lowerUnique = (xs: string[]) => [...new Set(xs.map((x) => x.toLowerCase()))];

export function loadConfig(env: Env = process.env): AppConfig {
  const host = env.DATABRICKS_HOST?.trim();
  if (!host) throw new ConfigError('DATABRICKS_HOST is not set (Databricks Apps sets it; for local dev put it in .env)');
  if (!env.CE_WORKSPACE_IDS?.trim()) {
    throw new ConfigError('CE_WORKSPACE_IDS is required: "*" or comma-separated ids (SELECT workspace_id FROM system.access.workspaces_latest)');
  }
  const workspaceIds = check(WORKSPACE_IDS, env.CE_WORKSPACE_IDS, 'CE_WORKSPACE_IDS').split(',').map((s) => s.trim());

  const levelKeys = check(z.array(TAG_KEY).max(6), json(env, 'CE_HIERARCHY_LEVELS', '[]'), 'CE_HIERARCHY_LEVELS');
  const aliasMap = check(z.record(TAG_KEY, z.array(TAG_KEY)), json(env, 'CE_TAG_ALIASES', '{}'), 'CE_TAG_ALIASES');
  for (const k of Object.keys(aliasMap)) {
    if (!levelKeys.some((l) => l.toLowerCase() === k.toLowerCase())) throw new ConfigError(`CE_TAG_ALIASES: "${k}" is not one of CE_HIERARCHY_LEVELS`);
  }
  const levels: Level[] = levelKeys.map((key) => ({
    key,
    aliases: Object.entries(aliasMap).filter(([k]) => k.toLowerCase() === key.toLowerCase()).flatMap(([, v]) => v),
  }));

  // Empty ("" or "[]") means the default chain; bundles pass "[]" because Databricks Apps rejects empty env values.
  const customChain = check(z.array(CHAIN_ENTRY), json(env, 'CE_WAREHOUSE_SPLIT_CHAIN', '[]'), 'CE_WAREHOUSE_SPLIT_CHAIN');
  const splitChain = customChain.length
    ? customChain
    : [...levelKeys.map((k) => `tag:${k}`), 'tag:@@dbt_model_name', 'client_application', 'executed_by'];

  const defaultLookbackDays = number(env, 'CE_DEFAULT_LOOKBACK_DAYS', 30, 1, 365, true);
  const maxLookbackDays = number(env, 'CE_MAX_LOOKBACK_DAYS', 90, 1, 365, true);
  if (defaultLookbackDays > maxLookbackDays) throw new ConfigError('CE_DEFAULT_LOOKBACK_DAYS cannot exceed CE_MAX_LOOKBACK_DAYS');

  return {
    appTitle: check(z.string().min(1).max(60), env.CE_APP_TITLE?.trim() || 'Lakehouse Cost Explorer', 'CE_APP_TITLE'),
    theme: check(z.string().regex(/^[a-z0-9_-]+$/, 'lowercase letters, digits, hyphens and underscores'), env.CE_THEME?.trim() || 'databricks', 'CE_THEME'),
    workspaceHost: (host.startsWith('http') ? host : `https://${host}`).replace(/\/+$/, ''),
    servicePrincipalId: env.DATABRICKS_CLIENT_ID?.trim() || null,
    workspaceIds,
    levels,
    splitChain,
    discountPct: number(env, 'CE_DISCOUNT_PCT', 0, 0, 100),
    // Unity Catalog tag naming a table's cost owner ('' = Unity Catalog owners only)
    tableOwnerTag: env.CE_TABLE_OWNER_TAG?.trim() ? check(TAG_KEY, env.CE_TABLE_OWNER_TAG, 'CE_TABLE_OWNER_TAG') : '',
    defaultLookbackDays,
    maxLookbackDays,
    cacheTtlSeconds: number(env, 'CE_CACHE_TTL_SECONDS', 3600, 60, 86400, true),
    prewarmIntervalMinutes: number(env, 'CE_PREWARM_INTERVAL_MINUTES', 0, 0, 1440, true),
    // Re-warm at this minute past every hour (0-59); -1 or blank = off. Set it a few minutes after the refresh job so
    // the warehouse is already awake and the pre-warm costs no extra warehouse time.
    prewarmAtMinute: (() => {
      const raw = env.CE_PREWARM_AT_MINUTE?.trim();
      return !raw || raw === '-1' ? null : number(env, 'CE_PREWARM_AT_MINUTE', 0, 0, 59, true);
    })(),
    // sp = the app's service principal runs queries (standalone app); obo = each signed-in user (app spaces).
    authMode: check(z.enum(['sp', 'obo']), env.CE_AUTH_MODE?.trim() || 'sp', 'CE_AUTH_MODE'),
    queryParams: {
      workspace_ids: workspaceIds.join(','),
      levels_json: JSON.stringify(levels.map((l) => lowerUnique([l.key, ...l.aliases]))),
      split_chain_json: JSON.stringify(splitChain),
    },
  };
}

/**
 * Staging decides the query identity by file suffix (`.obo.sql` runs as the signed-in user); CE_AUTH_MODE drives
 * pre-warm and the Setup page. Returns an error message when they disagree, so a mis-staged deploy fails fast.
 */
export function queryAuthMismatch(files: string[], mode: 'sp' | 'obo'): string | null {
  const wrong = files.filter((f) => f.endsWith('.sql') && (mode === 'obo') !== f.endsWith('.obo.sql'));
  if (!wrong.length) return null;
  const restage = mode === 'obo' ? 'npm run deploy:stage -- --auth=obo' : 'npm run deploy:stage';
  return `CE_AUTH_MODE=${mode} but config/queries has ${wrong.slice(0, 3).join(', ')}${wrong.length > 3 ? ' ...' : ''}; restage with \`${restage}\``;
}

/**
 * A deployed app reads the tables the refresh job writes, never the system tables directly. Staging records that in
 * config/queries/.source; an app started from unstaged queries would scan account-wide system tables on every click.
 */
export function stagedQueriesMismatch(marker: string | null): string | null {
  if (marker?.trim() === 'materialized') return null;
  return 'the queries are not staged for the materialized tables; run `npm run deploy:stage -- --mat-schema=<catalog.schema>` and redeploy';
}
