import { readdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expandSql, fileLoader } from './expand-sql';
import { quoteSchema } from './refresh-sql';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SRC_DIR = join(root, 'config', 'queries-src');
export const OUT_DIR = join(root, 'config', 'queries');
const MARK = 'by tools/build-queries.ts';

/** Partials swapped in to read the materialized tables instead of scanning system tables. */
export const MATERIALIZED_OVERRIDES: Record<string, string> = { all_lines: 'all_lines_mat', names: 'names_mat', owners: 'owners_mat', job_runs: 'job_runs_mat', billing_check: 'billing_check_mat', query_status: 'query_status_mat' };

export type BuildOptions = { overrides?: Record<string, string>; matSchema?: string };

export function buildAll(opts: BuildOptions = {}): Map<string, string> {
  const base = fileLoader(join(SRC_DIR, 'partials'));
  const load = (name: string) => base(opts.overrides?.[name] ?? name);
  const schema = opts.matSchema ? quoteSchema(opts.matSchema) : null;
  const out = new Map<string, string>();
  for (const f of readdirSync(SRC_DIR).filter((n) => n.endsWith('.sql')).sort()) {
    let sql = expandSql(readFileSync(join(SRC_DIR, f), 'utf8'), load, `-- GENERATED from config/queries-src/${f} ${MARK}. Do not edit.`);
    if (schema) sql = sql.replaceAll('__MAT_SCHEMA__', schema);
    out.set(f, sql);
  }
  return out;
}

/** Generated files that no longer have a source (only files carrying our banner are managed). */
export function staleGenerated(built: Map<string, string>): string[] {
  return readdirSync(OUT_DIR)
    .filter((n) => n.endsWith('.sql') && !built.has(n))
    .filter((n) => readFileSync(join(OUT_DIR, n), 'utf8').includes(MARK));
}

function main(check: boolean) {
  const built = buildAll();
  const problems: string[] = [];
  for (const [f, sql] of built) {
    const target = join(OUT_DIR, f);
    const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
    if (current === sql) continue;
    if (check) problems.push(`out of date: config/queries/${f}`);
    else writeFileSync(target, sql);
  }
  for (const f of staleGenerated(built)) {
    if (check) problems.push(`stale generated file: config/queries/${f}`);
    else rmSync(join(OUT_DIR, f));
  }
  if (problems.length) {
    console.error(`${problems.join('\n')}\nRun: npm run queries:build`);
    process.exit(1);
  }
  console.log(`${check ? 'checked' : 'built'} ${built.size} queries`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.includes('--check'));
