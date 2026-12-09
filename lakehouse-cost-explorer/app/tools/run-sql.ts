import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type SqlParam = { name: string; value: string; type: 'STRING' | 'DATE' | 'DOUBLE' | 'INT' };
export type Row = Record<string, string | null>;

const cli = (args: string[]) =>
  JSON.parse(execFileSync('databricks', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }));

/** Runs one statement on CE_TEST_WAREHOUSE_ID and returns rows as strings. Only params referenced as :name are sent. */
export function runSql(statement: string, params: SqlParam[] = []): Row[] {
  const profile = process.env.CE_PROFILE ?? 'DEFAULT';
  const warehouseId = process.env.CE_TEST_WAREHOUSE_ID;
  if (!warehouseId) throw new Error('Set CE_TEST_WAREHOUSE_ID to a SQL warehouse id');
  const used = params.filter((p) => new RegExp(`:${p.name}\\b`).test(statement));
  const dir = mkdtempSync(join(tmpdir(), 'ce-sql-'));
  try {
    const body = join(dir, 'body.json');
    writeFileSync(body, JSON.stringify({
      statement, warehouse_id: warehouseId, parameters: used,
      wait_timeout: '50s', on_wait_timeout: 'CONTINUE', format: 'JSON_ARRAY', disposition: 'INLINE',
    }));
    let res = cli(['api', 'post', '/api/2.0/sql/statements', '--json', `@${body}`, '--profile', profile]);
    while (res.status?.state === 'PENDING' || res.status?.state === 'RUNNING') {
      execFileSync('sleep', ['3']);
      res = cli(['api', 'get', `/api/2.0/sql/statements/${res.statement_id}`, '--profile', profile]);
    }
    if (res.status?.state !== 'SUCCEEDED') {
      throw new Error(`SQL ${res.status?.state}: ${res.status?.error?.message ?? 'unknown'}\n--- statement ---\n${statement}`);
    }
    const cols: string[] = (res.manifest?.schema?.columns ?? []).map((c: { name: string }) => c.name);
    return (res.result?.data_array ?? []).map((r: (string | null)[]) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
