import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fileLoader } from '../../tools/expand-sql';
import { buildRefreshStatements, JOB_PARAMETER_NAMES, quoteSchema, splitStatements, LINE_COLUMNS } from '../../tools/refresh-sql';

const load = fileLoader(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'queries-src', 'partials'));

describe('quoteSchema (the schema is baked into SQL, so it must be strictly validated)', () => {
  it('quotes catalog and schema separately', () => expect(quoteSchema('main.cost_explorer')).toBe('`main`.`cost_explorer`'));
  it('allows hyphens', () => expect(quoteSchema('my-cat.my_sch')).toBe('`my-cat`.`my_sch`'));
  it.each(['', 'onlyone', 'a.b.c', 'a.b; DROP TABLE x', 'a.`b`', 'a. b', "a.b'", 'a.b--'])('rejects %j', (bad) => {
    expect(() => quoteSchema(bad)).toThrow(/schema/i);
  });
});

describe('splitStatements', () => {
  it('splits on statement-ending semicolons and drops blanks', () => expect(splitStatements('a;\n\nb;\n')).toEqual(['a', 'b']));
});

describe('buildRefreshStatements', () => {
  const stmts = buildRefreshStatements(load, 'main.ce');
  const all = stmts.join('\n;\n');
  it('creates each table if missing, then refreshes atomically by date', () => {
    expect(stmts.filter((s) => /^CREATE TABLE IF NOT EXISTS `main`\.`ce`\.cost_lines/.test(s))).toHaveLength(1);
    expect(stmts.filter((s) => /^CREATE TABLE IF NOT EXISTS `main`\.`ce`\.cost_reconcile/.test(s))).toHaveLength(1);
    expect(all).toMatch(/INSERT INTO `main`\.`ce`\.cost_lines REPLACE USING \(usage_date\)/);
    expect(all).toMatch(/INSERT INTO `main`\.`ce`\.cost_reconcile REPLACE USING \(usage_date\)/);
    expect(all).toMatch(/CREATE OR REPLACE TABLE `main`\.`ce`\.cost_names/);
  });
  it('turns the date window into job-parameter expressions (backfill when empty, else the last few days)', () => {
    expect(all).not.toMatch(/:date_from|:date_to/);
    expect(all).toMatch(/CAST\(:backfill_days AS INT\)/);
    expect(all).toMatch(/CAST\(:refresh_days AS INT\)/);
  });
  it('builds lines, bill and check from one copy of the usage taken before any of them, so they see the same rows', () => {
    const snap = stmts.findIndex((x) => x.startsWith('CREATE OR REPLACE TABLE `main`.`ce`.cost_usage_snapshot'));
    expect(snap).toBeGreaterThan(-1);
    for (const t of ['cost_lines', 'cost_reconcile', 'cost_billing_check']) {
      const i = stmts.findIndex((x) => x.startsWith(`INSERT INTO \`main\`.\`ce\`.${t}`));
      expect(i).toBeGreaterThan(snap);
      expect(stmts[i]).toMatch(/FROM `main`\.`ce`\.cost_usage_snapshot/);
      expect(stmts[i]).not.toMatch(/FROM system\.billing\.usage\b/);
    }
  });
  it('widens the refresh window to cover a gap since the newest stored day, up to the backfill size', () => {
    for (const t of ['cost_lines', 'cost_reconcile']) {
      const ins = stmts.find((x) => x.startsWith(`INSERT INTO \`main\`.\`ce\`.${t}`))!;
      expect(ins).toMatch(new RegExp(`datediff\\(current_date\\(\\), \\(SELECT max\\(usage_date\\) FROM \`main\`\\.\`ce\`\\.${t}\\)\\)`));
      expect(ins).toMatch(/least\(CAST\(:backfill_days AS INT\), greatest\(CAST\(:refresh_days AS INT\)/);
    }
  });
  it('checks emptiness of the table it refreshes, never one that does not exist yet', () => {
    const create = stmts.find((s) => s.startsWith('CREATE TABLE IF NOT EXISTS `main`.`ce`.cost_lines'))!;
    expect(create).not.toMatch(/SELECT count\(\*\) FROM/);
    const recon = stmts.find((s) => s.startsWith('INSERT INTO `main`.`ce`.cost_reconcile'))!;
    expect(recon).toMatch(/SELECT count\(\*\) FROM `main`\.`ce`\.cost_reconcile/);
  });
  it('is fully expanded', () => {
    expect(all).not.toMatch(/\{\{|@include|-- @param/);
  });

  it('derives the tag levels and split chain from the raw bundle variables, never from precomputed JSON', () => {
    expect(all).not.toMatch(/:levels_json|:split_chain_json/);
    expect(all).toMatch(/:hierarchy_levels/);
    expect(all).toMatch(/:tag_aliases/);
    expect(all).toMatch(/:warehouse_split_chain/);
    expect(JOB_PARAMETER_NAMES).toEqual(expect.arrayContaining(['hierarchy_levels', 'tag_aliases', 'warehouse_split_chain']));
    expect(JOB_PARAMETER_NAMES).not.toContain('levels_json');
  });
});

describe('price basis in the stored tables', () => {
  const stmts = buildRefreshStatements(load, 'main.ce');
  it('always computes at list price (the app applies List/Discounted when it reads)', () => {
    for (const s of stmts) expect(s).not.toMatch(/:basis\b/);
    expect(stmts[1]).toMatch(/CASE WHEN 'list' = 'net'/);
  });
  it('stores the contract-priced share next to list cost, in lines and in the per-day bill', () => {
    expect(LINE_COLUMNS).toEqual(expect.arrayContaining(['usd', 'c_usd', 'c_list_usd']));
    expect(stmts.find((x) => x.startsWith('INSERT INTO `main`.`ce`.cost_reconcile'))).toMatch(/max_end, sum\(c_usd\) AS c_usd, sum\(c_list_usd\) AS c_list_usd, sum\(e_usd\) AS e_usd FROM/);
    expect(LINE_COLUMNS.slice(-6)).toEqual(['c_usd', 'c_list_usd', 'sku_name', 'cost_source', 'e_usd', 'uc_object']);   // appended in order, matching ALTER TABLE ADD COLUMNS
    expect(stmts.find((x) => x.startsWith('INSERT INTO `main`.`ce`.cost_lines'))).toMatch(/system\.billing\.account_prices/);
  });
});
