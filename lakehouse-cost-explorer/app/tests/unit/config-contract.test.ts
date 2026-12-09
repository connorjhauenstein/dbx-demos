import { expect, it } from 'vitest';
import { loadConfig } from '../../server/config';
import { PublicConfigSchema } from '../../client/src/lib/config-schema';

it('server config satisfies the client schema', () => {
  const cfg = loadConfig({ DATABRICKS_HOST: 'h', CE_WORKSPACE_IDS: '1', CE_HIERARCHY_LEVELS: '["a"]' });
  expect(PublicConfigSchema.parse(JSON.parse(JSON.stringify(cfg)))).toEqual(cfg);
});
