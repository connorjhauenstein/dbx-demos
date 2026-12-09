import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../server/config';
import { CHAIN_EXPR, LEVELS_EXPR } from '../../tools/refresh-sql';
import { runSql } from '../../tools/run-sql';

const BASE = { DATABRICKS_HOST: 'h', CE_WORKSPACE_IDS: '1' };
const CASES: [string, Record<string, string>][] = [
  ['two levels, no aliases', { CE_HIERARCHY_LEVELS: '["cost_function","cost_service"]' }],
  ['mixed case with aliases (any case)', { CE_HIERARCHY_LEVELS: '["Cost_Function","team"]', CE_TAG_ALIASES: '{"cost_function":["CostFunction","costFunction","COSTFUNCTION"]}' }],
  ['no levels', {}],
  ['explicit chain', { CE_HIERARCHY_LEVELS: '["a"]', CE_WAREHOUSE_SPLIT_CHAIN: '["tag:b","client_application"]' }],
];

describe('the refresh job derives the same levels and split chain as the app (cache and key parity)', () => {
  it.each(CASES)('%s', (_name, env) => {
    const cfg = loadConfig({ ...BASE, ...env });
    const p = (name: string, value: string) => ({ name, value, type: 'STRING' as const });
    const [row] = runSql(`SELECT ${LEVELS_EXPR} AS levels, ${CHAIN_EXPR} AS chain`, [
      p('hierarchy_levels', env.CE_HIERARCHY_LEVELS ?? '[]'), p('tag_aliases', env.CE_TAG_ALIASES ?? '{}'), p('warehouse_split_chain', env.CE_WAREHOUSE_SPLIT_CHAIN ?? '[]'),
    ]);
    expect(JSON.parse(row.levels!)).toEqual(JSON.parse(cfg.queryParams.levels_json));
    expect(JSON.parse(row.chain!)).toEqual(JSON.parse(cfg.queryParams.split_chain_json));
  });
});
