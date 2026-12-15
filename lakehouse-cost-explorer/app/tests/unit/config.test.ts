import { describe, expect, it } from 'vitest';
import { loadConfig, ConfigError } from '../../server/config';

const BASE = { DATABRICKS_HOST: 'adb-1.azuredatabricks.net', CE_WORKSPACE_IDS: '123' };

describe('loadConfig', () => {
  it('applies defaults', () => {
    const c = loadConfig(BASE);
    expect(c).toMatchObject({
      workspaceIds: ['123'], levels: [], discountPct: 0, tableOwnerTag: '',
      defaultLookbackDays: 30, maxLookbackDays: 90, theme: 'databricks', appTitle: 'Lakehouse Cost Explorer',
      workspaceHost: 'https://adb-1.azuredatabricks.net', servicePrincipalId: null,
      cacheTtlSeconds: 3600, prewarmIntervalMinutes: 0, authMode: 'sp',
    });
    expect(c.splitChain).toEqual(['tag:@@dbt_model_name', 'client_application', 'executed_by']);
    expect(c.queryParams).toEqual({ workspace_ids: '123', levels_json: '[]', split_chain_json: JSON.stringify(c.splitChain) });
  });

  it('builds lower-cased level alias lists and the default split chain', () => {
    const c = loadConfig({ ...BASE, CE_HIERARCHY_LEVELS: '["cost_function","Cost_Service"]', CE_TAG_ALIASES: '{"cost_function":["costFunction","CostFunction"]}' });
    expect(JSON.parse(c.queryParams.levels_json)).toEqual([['cost_function', 'costfunction'], ['cost_service']]);
    expect(c.splitChain).toEqual(['tag:cost_function', 'tag:Cost_Service', 'tag:@@dbt_model_name', 'client_application', 'executed_by']);
  });

  it('treats an empty split chain ([] or blank) as the default chain (Databricks Apps rejects empty env values)', () => {
    const base = loadConfig({ ...BASE, CE_HIERARCHY_LEVELS: '["a"]' }).splitChain;
    expect(loadConfig({ ...BASE, CE_HIERARCHY_LEVELS: '["a"]', CE_WAREHOUSE_SPLIT_CHAIN: '[]' }).splitChain).toEqual(base);
    expect(loadConfig({ ...BASE, CE_HIERARCHY_LEVELS: '["a"]', CE_WAREHOUSE_SPLIT_CHAIN: '  ' }).splitChain).toEqual(base);
  });

  it('reads the hourly pre-warm minute; blank or -1 means off', () => {
    expect(loadConfig(BASE).prewarmAtMinute).toBeNull();
    expect(loadConfig({ ...BASE, CE_PREWARM_AT_MINUTE: '-1' }).prewarmAtMinute).toBeNull();
    expect(loadConfig({ ...BASE, CE_PREWARM_AT_MINUTE: '12' }).prewarmAtMinute).toBe(12);
    expect(loadConfig({ ...BASE, CE_PREWARM_AT_MINUTE: '0' }).prewarmAtMinute).toBe(0);
  });

  it('accepts obo auth mode', () => {
    expect(loadConfig({ ...BASE, CE_AUTH_MODE: 'obo' }).authMode).toBe('obo');
  });

  it('accepts "*" and lists of workspace ids with spaces', () => {
    expect(loadConfig({ ...BASE, CE_WORKSPACE_IDS: '*' }).workspaceIds).toEqual(['*']);
    expect(loadConfig({ ...BASE, CE_WORKSPACE_IDS: '1, 2' }).queryParams.workspace_ids).toBe('1,2');
  });

  it.each([
    [{ CE_WORKSPACE_IDS: '' }, /CE_WORKSPACE_IDS is required/],
    [{ CE_WORKSPACE_IDS: 'abc' }, /CE_WORKSPACE_IDS/],
    [{ CE_HIERARCHY_LEVELS: '[cost_function]' }, /CE_HIERARCHY_LEVELS is not valid JSON/],
    [{ CE_HIERARCHY_LEVELS: '["a\\nb"]' }, /CE_HIERARCHY_LEVELS/],
    [{ CE_HIERARCHY_LEVELS: '["a"]', CE_TAG_ALIASES: '{"b":["c"]}' }, /"b" is not one of CE_HIERARCHY_LEVELS/],
    [{ CE_WAREHOUSE_SPLIT_CHAIN: '["warehouse_id"]' }, /CE_WAREHOUSE_SPLIT_CHAIN/],
    [{ CE_DISCOUNT_PCT: '150' }, /CE_DISCOUNT_PCT/],
    [{ CE_DEFAULT_LOOKBACK_DAYS: '120', CE_MAX_LOOKBACK_DAYS: '90' }, /CE_DEFAULT_LOOKBACK_DAYS/],
    [{ CE_THEME: 'Acme Brand' }, /CE_THEME/],
    [{ CE_CACHE_TTL_SECONDS: '10' }, /CE_CACHE_TTL_SECONDS/],
    [{ CE_AUTH_MODE: 'user' }, /CE_AUTH_MODE/],
    [{ CE_PREWARM_INTERVAL_MINUTES: '-5' }, /CE_PREWARM_INTERVAL_MINUTES/],
    [{ CE_PREWARM_AT_MINUTE: '75' }, /CE_PREWARM_AT_MINUTE/],
    [{ CE_PREWARM_AT_MINUTE: 'noon' }, /CE_PREWARM_AT_MINUTE/],
  ])('rejects %o', (patch, msg) => {
    expect(() => loadConfig({ ...BASE, ...patch })).toThrow(ConfigError);
    expect(() => loadConfig({ ...BASE, ...patch })).toThrow(msg);
  });

  it('requires DATABRICKS_HOST', () => {
    expect(() => loadConfig({ CE_WORKSPACE_IDS: '1' })).toThrow(/DATABRICKS_HOST/);
  });
});

import { queryAuthMismatch } from '../../server/config';

describe('queryAuthMismatch (staged query files must match CE_AUTH_MODE)', () => {
  it('accepts matching modes', () => {
    expect(queryAuthMismatch(['summary.sql', 'trend.sql'], 'sp')).toBeNull();
    expect(queryAuthMismatch(['summary.obo.sql', 'trend.obo.sql'], 'obo')).toBeNull();
  });
  it('reports SP-staged queries on an OBO app and vice versa', () => {
    expect(queryAuthMismatch(['summary.sql', 'trend.obo.sql'], 'obo')).toMatch(/CE_AUTH_MODE=obo.*summary\.sql/);
    expect(queryAuthMismatch(['summary.obo.sql'], 'sp')).toMatch(/CE_AUTH_MODE=sp.*summary\.obo\.sql/);
  });
  it('ignores non-SQL files', () => {
    expect(queryAuthMismatch(['schema.ts', 'summary.obo.sql'], 'obo')).toBeNull();
  });
});

import { stagedQueriesMismatch } from '../../server/config';

describe('ConfigError', () => {
  it('is named, so a startup failure prints as "ConfigError: ..."', () => {
    expect(new ConfigError('x').name).toBe('ConfigError');
  });
});

describe('staged queries (a deployed app always reads the materialized tables)', () => {
  it('has no data-source setting any more, and ignores a stale CE_DATA_SOURCE', () => {
    expect(loadConfig(BASE)).not.toHaveProperty('dataSource');
    expect(() => loadConfig({ ...BASE, CE_DATA_SOURCE: 'live' })).not.toThrow();
  });
  it('accepts queries staged for the materialized tables', () => {
    expect(stagedQueriesMismatch('materialized\n')).toBeNull();
  });
  it('rejects a missing or unknown marker and says how to restage', () => {
    expect(stagedQueriesMismatch(null)).toMatch(/npm run deploy:stage -- --mat-schema=<catalog\.schema>/);
    expect(stagedQueriesMismatch('live')).toMatch(/deploy:stage -- --mat-schema=/);
  });
});

describe('tag keys', () => {
  it('accepts prefixed keys such as data:cost_function, and commas or backslashes', () => {
    const c = loadConfig({ ...BASE, CE_HIERARCHY_LEVELS: '["data:cost_function","data:cost_service"]', CE_TAG_ALIASES: '{"data:cost_function":["team,a\\\\b"]}' });
    expect(c.levels.map((l) => l.key)).toEqual(['data:cost_function', 'data:cost_service']);
    expect(c.levels[0].aliases).toEqual(['team,a\\b']);
    expect(c.splitChain.slice(0, 2)).toEqual(['tag:data:cost_function', 'tag:data:cost_service']);
  });
});
