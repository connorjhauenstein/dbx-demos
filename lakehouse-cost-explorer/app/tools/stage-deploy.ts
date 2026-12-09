import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAll, MATERIALIZED_OVERRIDES } from './build-queries';
import { fileLoader } from './expand-sql';
import { buildRefreshStatements, quoteSchema } from './refresh-sql';

// Databricks Apps runs `npm install` on deploy. In our dev workspace that install stalled until the ~8-minute
// watchdog whether it had 1,376 packages or 403, so we deploy a self-contained bundle with ZERO dependencies:
// tsdown.deploy.config.ts inlines @databricks/appkit, zod and the rest; the client is the prebuilt client/dist.

type Pkg = { name: string; version: string; type?: string; scripts?: Record<string, string> };

export function runtimePackageJson(root: Pkg) {
  return { name: root.name, version: root.version, private: true as const, type: root.type, scripts: { start: root.scripts!.start }, dependencies: {} };
}

export type AuthMode = 'sp' | 'obo';
export type StageArgs = { auth: AuthMode; matSchema: string };

export function parseStageArgs(argv: string[]): StageArgs {
  const get = (name: string) => argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
  const auth = get('auth') ?? 'sp';
  const matSchema = get('mat-schema');
  if (get('source') !== undefined) throw new Error('--source is no longer needed: the app always reads the materialized tables. Pass --mat-schema=<catalog.schema> only.');
  if (auth !== 'sp' && auth !== 'obo') throw new Error(`--auth must be sp or obo (got ${auth})`);
  if (!matSchema) throw new Error('--mat-schema=<catalog.schema> is required (the schema the refresh job writes its tables to)');
  return { auth, matSchema };
}

/** AppKit runs `<key>.obo.sql` as the signed-in user (per-user cache); `<key>.sql` as the service principal. */
export function stagedQueryName(file: string, auth: AuthMode): string {
  if (auth !== 'obo' || !file.endsWith('.sql') || file.endsWith('.obo.sql')) return file;
  return file.replace(/\.sql$/, '.obo.sql');
}

/** Booting the staged server with no config must fail on config, not on module resolution. */
export function classifyBoot(output: string): { ok: true } | { ok: false; reason: string } {
  const missing = /ERR_MODULE_NOT_FOUND\]?:? Cannot find (?:package|module) '([^']+)'/.exec(output);
  if (missing) return { ok: false, reason: `missing module: ${missing[1]}` };
  if (/^ConfigError:/m.test(output)) return { ok: true };
  return { ok: false, reason: `unexpected boot output: ${output.slice(0, 300)}` };
}

function main() {
  const { auth, matSchema } = parseStageArgs(process.argv.slice(2));
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const out = join(root, '.deploy');
  if (!existsSync(join(root, 'client/dist/index.html'))) throw new Error('missing client/dist: run npm run build first');

  execFileSync('npx', ['tsdown', '-c', 'tsdown.deploy.config.ts'], { cwd: root, stdio: 'inherit' });

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(root, '.deploy-build', 'dist'), join(out, 'dist'), { recursive: true });
  cpSync(join(root, 'client', 'dist'), join(out, 'client', 'dist'), { recursive: true });
  cpSync(join(root, 'config'), join(out, 'config'), { recursive: true, filter: (src) => !src.includes('queries-src') });
  const qdir = join(out, 'config', 'queries');
  // Rebuild the queries to read the materialized tables, and emit the refresh job's SQL next to them.
  rmSync(qdir, { recursive: true, force: true });
  mkdirSync(qdir, { recursive: true });
  for (const [file, sql] of buildAll({ overrides: MATERIALIZED_OVERRIDES, matSchema })) writeFileSync(join(qdir, file), sql);
  mkdirSync(join(out, 'jobs'), { recursive: true });
  const statements = buildRefreshStatements(fileLoader(join(root, 'config', 'queries-src', 'partials')), matSchema);
  writeFileSync(join(out, 'jobs', 'refresh_cost_lines.sql'), `${statements.join(';\n\n')};\n`);
  writeFileSync(join(qdir, '.source'), 'materialized\n');
  // where the server keeps shared results it computes itself (the not-yet-billed estimate: server/inflight.ts)
  writeFileSync(join(qdir, '.mat_schema'), `${quoteSchema(matSchema)}\n`);
  for (const f of readdirSync(qdir).filter((n) => n.endsWith('.sql'))) {
    const to = stagedQueryName(f, auth);
    if (to !== f) renameSync(join(qdir, f), join(qdir, to));
  }
  writeFileSync(join(out, 'package.json'), `${JSON.stringify(runtimePackageJson(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))), null, 2)}\n`);

  // Guard: with no node_modules and no config, a correct bundle loads every module and then stops on ConfigError.
  const boot = spawnSync(process.execPath, ['dist/server.js'], { cwd: out, env: { PATH: process.env.PATH ?? '' }, encoding: 'utf8', timeout: 30_000 });
  const verdict = classifyBoot(`${boot.stdout}\n${boot.stderr}`);
  if (!verdict.ok) throw new Error(`staged bundle failed to load: ${verdict.reason}`);
  console.log(`staged .deploy (auth=${auth}, tables=${matSchema}): zero runtime dependencies; boot check passed (all modules resolved)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
