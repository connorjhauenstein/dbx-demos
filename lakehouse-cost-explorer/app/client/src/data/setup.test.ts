import { expect, it } from 'vitest';
import { grantStatements } from './setup';

const probe = (schema: string, table = `system.${schema}.t`) => ({ schema, table });

it('grants USE CATALOG once plus USE SCHEMA/SELECT per failing schema', () => {
  expect(grantStatements('abc-123', [probe('billing'), probe('query'), probe('billing', 'system.billing.u')])).toEqual([
    'GRANT USE CATALOG ON CATALOG system TO `abc-123`;',
    'GRANT USE SCHEMA, SELECT ON SCHEMA system.billing TO `abc-123`;',
    'GRANT USE SCHEMA, SELECT ON SCHEMA system.query TO `abc-123`;',
  ]);
});

it('grants SELECT per table where the schema only allows that', () => {
  expect(grantStatements('abc-123', [probe('data_classification', 'system.data_classification.results')])).toEqual([
    'GRANT USE CATALOG ON CATALOG system TO `abc-123`;',
    'GRANT SELECT ON TABLE system.data_classification.results TO `abc-123`;',
  ]);
});
