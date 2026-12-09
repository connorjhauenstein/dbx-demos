import { describe, expect, it } from 'vitest';
import { classifyBoot, runtimePackageJson, stagedQueryName } from '../../tools/stage-deploy';

const ROOT = {
  name: 'lakehouse-cost-explorer', version: '1.0.0', type: 'module',
  scripts: { start: 'NODE_ENV=production node --env-file-if-exists=./.env ./dist/server.js', build: 'x', dev: 'y' },
  dependencies: { '@databricks/appkit': '0.84.0', zod: '4.3.6' },
};

describe('stage-deploy', () => {
  it('builds a zero-dependency package.json with only the start script', () => {
    expect(runtimePackageJson(ROOT)).toEqual({
      name: 'lakehouse-cost-explorer', version: '1.0.0', private: true, type: 'module',
      scripts: { start: ROOT.scripts.start }, dependencies: {},
    });
  });
  it('treats a ConfigError on a config-less boot as "every module resolved"', () => {
    expect(classifyBoot('ConfigError: DATABRICKS_HOST is not set (Databricks Apps sets it; ...)')).toEqual({ ok: true });
  });
  it('does not accept a ConfigError that only appears in echoed source', () => {
    expect(classifyBoot('throw new ConfigError(msg);\n^\nError: DATABRICKS_HOST is not set')).toMatchObject({ ok: false });
  });
  it('fails staging when the bundle cannot load a module', () => {
    expect(classifyBoot("Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@ast-grep/napi' imported from /x/dist/server.js"))
      .toEqual({ ok: false, reason: "missing module: @ast-grep/napi" });
  });
  it('fails staging on any other unexpected boot output', () => {
    expect(classifyBoot('SyntaxError: Unexpected token')).toMatchObject({ ok: false });
  });

  it('renames query files to .obo.sql for on-behalf-of-user deploys and leaves other files alone', () => {
    expect(stagedQueryName('summary.sql', 'obo')).toBe('summary.obo.sql');
    expect(stagedQueryName('summary.sql', 'sp')).toBe('summary.sql');
    expect(stagedQueryName('schema.ts', 'obo')).toBe('schema.ts');
    expect(stagedQueryName('already.obo.sql', 'obo')).toBe('already.obo.sql');
  });
});

import { parseStageArgs } from '../../tools/stage-deploy';

describe('parseStageArgs', () => {
  it('defaults to service-principal auth and needs the schema the refresh job writes to', () => {
    expect(parseStageArgs(['--mat-schema=main.ce'])).toEqual({ auth: 'sp', matSchema: 'main.ce' });
    expect(() => parseStageArgs([])).toThrow(/--mat-schema=<catalog\.schema>/);
  });
  it('reads auth and schema', () =>
    expect(parseStageArgs(['--auth=obo', '--mat-schema=main.ce'])).toEqual({ auth: 'obo', matSchema: 'main.ce' }));
  it('rejects unknown values and the removed --source flag', () => {
    expect(() => parseStageArgs(['--auth=x', '--mat-schema=main.ce'])).toThrow(/--auth/);
    expect(() => parseStageArgs(['--source=materialized', '--mat-schema=main.ce'])).toThrow(/--source.*no longer/);
  });
});
