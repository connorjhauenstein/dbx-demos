import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WorkspaceClient, type sql } from '@databricks/sdk-experimental';
import type { AppConfig } from './config';
import { isoDay } from '../shared/cost/range';

// The "not yet billed" estimate (config/queries/inflight.sql) scans recent system tables (~35 s), so the server owns it:
// one shared result for every visitor, recomputed at most every 30 minutes and only when someone asks (no idle timer
// keeps the warehouse awake). Deployed, each run is written to <schema>.cost_inflight, so other app instances, and this
// one after a restart, read it instead of recomputing; locally (no stored tables) it lives in memory.

export const FRESH_MS = 30 * 60_000;
const DAY_MS = 86_400_000;

export type InflightState = { rows: Record<string, unknown>[]; computedAt: number | null; refreshing: boolean; error: string | null };

/** Whether a result computed at `computedAt` is still fresh at `now` (pure: unit-tested). */
export const isFresh = (computedAt: number | null, now: number) => computedAt !== null && now - computedAt < FRESH_MS;

/** `-- @param name TYPE` lines -> the statement parameters, filled from the app config (pure: unit-tested). */
export function inflightParams(sqlText: string, cfg: Pick<AppConfig, 'discountPct' | 'queryParams'>, now: number): sql.StatementParameterListItem[] {
  const values: Record<string, string> = {
    date_from: isoDay(new Date(now - 13 * DAY_MS)), date_to: isoDay(new Date(now)),
    workspace_ids: cfg.queryParams.workspace_ids, basis: 'list', discount_pct: String(cfg.discountPct),
    levels_json: cfg.queryParams.levels_json, split_chain_json: cfg.queryParams.split_chain_json,
  };
  return [...sqlText.matchAll(/^--\s*@param\s+([a-z0-9_]+)\s+([A-Za-z]+)/gm)].map(([, name, type]) => {
    if (!(name in values)) throw new Error(`inflight.sql declares @param ${name}, which the server does not fill`);
    return { name, type: type.toUpperCase(), value: values[name] };
  });
}

export function createInflight(cfg: AppConfig, queriesDir = join(process.cwd(), 'config', 'queries')) {
  const sqlText = readFileSync(join(queriesDir, 'inflight.sql'), 'utf8');
  const schemaFile = join(queriesDir, '.mat_schema');
  let table = existsSync(schemaFile) ? `${readFileSync(schemaFile, 'utf8').trim()}.cost_inflight` : null;
  const warehouseId = process.env.DATABRICKS_WAREHOUSE_ID ?? '';
  let client: WorkspaceClient | null = null;
  const state: InflightState = { rows: [], computedAt: null, refreshing: false, error: null };
  let running: Promise<void> | null = null;

  async function runSql(statement: string, parameters: sql.StatementParameterListItem[] = []) {
    client ??= new WorkspaceClient({});
    let r = await client.statementExecution.executeStatement({
      warehouse_id: warehouseId, statement, parameters, format: 'JSON_ARRAY', disposition: 'INLINE', wait_timeout: '50s', on_wait_timeout: 'CONTINUE',
    });
    while (r.status?.state === 'PENDING' || r.status?.state === 'RUNNING') {
      await new Promise((ok) => setTimeout(ok, 2000));
      r = await client.statementExecution.getStatement({ statement_id: r.statement_id! });
    }
    if (r.status?.state !== 'SUCCEEDED') throw new Error(r.status?.error?.message ?? `statement ${r.status?.state ?? 'failed'}`);
    const cols = r.manifest?.schema?.columns?.map((c) => c.name ?? '') ?? [];
    return (r.result?.data_array ?? []).map((row) => Object.fromEntries(cols.map((c, i) => [c, row[i]])));
  }

  const load = (rows: Record<string, unknown>[]) => {
    state.rows = rows;
    const at = rows.length ? Date.parse(`${String(rows[0].computed_at).replace(' ', 'T')}Z`) : NaN;
    state.computedAt = Number.isFinite(at) ? at : Date.now();
  };

  async function refresh() {
    const params = inflightParams(sqlText, cfg, Date.now());
    if (table) {
      try {
        // Another instance (or this one before a restart) may have run it recently: reuse that result.
        const stored = await runSql(`SELECT * FROM ${table} ORDER BY usd_list DESC`).catch(() => null);
        const at = stored?.[0] ? Date.parse(`${String(stored[0].computed_at).replace(' ', 'T')}Z`) : NaN;
        if (stored && isFresh(Number.isFinite(at) ? at : null, Date.now())) {
          load(stored);
          console.log(`[cost-explorer] not-yet-billed estimate: reused from ${table} (computed ${Math.round((Date.now() - at) / 60_000)} min ago)`);
          return;
        }
        const t0 = Date.now();
        await runSql(`CREATE OR REPLACE TABLE ${table} AS\n${sqlText}`, params);
        load(await runSql(`SELECT * FROM ${table} ORDER BY usd_list DESC`));
        console.log(`[cost-explorer] not-yet-billed estimate: computed and stored in ${table} in ${Math.round((Date.now() - t0) / 1000)} s`);
        return;
      } catch (err) {
        // e.g. no CREATE TABLE / MODIFY grant: keep working, just without sharing the result
        console.warn(`[cost-explorer] could not store the not-yet-billed estimate in ${table}; keeping it in memory:`, err instanceof Error ? err.message : err);
        table = null;
      }
    }
    const t0 = Date.now();
    load(await runSql(sqlText, params));
    console.log(`[cost-explorer] not-yet-billed estimate: computed in ${Math.round((Date.now() - t0) / 1000)} s (in memory)`);
  }

  /** The current estimate. Starts one background refresh (never two at once) when it is missing or older than 30 minutes. */
  function get(): InflightState {
    if (!running && !isFresh(state.computedAt, Date.now())) {
      state.refreshing = true;
      running = refresh()
        .then(() => { state.error = null; })
        .catch((err: unknown) => { state.error = err instanceof Error ? err.message : String(err); state.computedAt ??= null; })
        .finally(() => { state.refreshing = false; running = null; });
    }
    return { ...state };
  }

  return { get };
}
