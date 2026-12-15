import { describe, expect, it } from 'vitest';
import { idTail, labelForResourceType, labelForSplitKey, resourceName, runLabel, skuLabel, tailFor, workspaceLabel } from './labels';

describe('labelForResourceType', () => {
  it('gives plain names and icons', () => {
    expect(labelForResourceType('job')).toEqual({ label: 'Job', icon: 'job' });
    expect(labelForResourceType('warehouse')).toEqual({ label: 'Warehouse share', icon: 'warehouse' });
    expect(labelForResourceType('product')).toEqual({ label: 'Product', icon: 'product' });
  });
  it('falls back to a capitalised type for unknown ones', () => {
    expect(labelForResourceType('mystery')).toEqual({ label: 'Mystery', icon: 'product' });
  });
});

describe('labelForSplitKey', () => {
  it('labels idle time', () => expect(labelForSplitKey('Idle')).toEqual({ label: 'Idle time', kind: 'idle' }));
  it('labels clients and users', () => {
    expect(labelForSplitKey('client: Databricks SQL Editor')).toEqual({ label: 'Client · Databricks SQL Editor', kind: 'client' });
    expect(labelForSplitKey('user: a@b.com')).toEqual({ label: 'User · a@b.com', kind: 'user' });
  });
  it('labels dbt models and tags', () => {
    expect(labelForSplitKey('@@dbt_model_name: fct_orders')).toEqual({ label: 'dbt model · fct_orders', kind: 'dbt' });
    expect(labelForSplitKey('cost_service: orders')).toEqual({ label: 'cost_service · orders', kind: 'tag' });
  });
  it('leaves unrecognised text alone', () => expect(labelForSplitKey('(other)')).toEqual({ label: '(other)', kind: 'other' }));
});

import { productLabel } from './labels';

describe('productLabel', () => {
  it('title-cases billing products and keeps acronyms', () => {
    expect(productLabel('VECTOR_SEARCH')).toBe('Vector Search');
    expect(productLabel('APPS')).toBe('Apps');
    expect(productLabel('AI_FUNCTIONS')).toBe('AI Functions');
    expect(productLabel('DATA_QUALITY_MONITORING')).toBe('Data Quality Monitoring');
    expect(productLabel('SQL')).toBe('SQL');
  });
  it('leaves non-enum text alone', () => expect(productLabel('Other')).toBe('Other'));
});

import { kindLabel } from './labels';

describe('kindLabel', () => {
  it('names every query kind from top_queries', () => {
    expect(['dbt', 'dashboard', 'genie', 'sql_editor', 'notebook', 'job', 'other'].map(kindLabel))
      .toEqual(['dbt', 'Dashboard', 'Genie', 'SQL editor', 'Notebook', 'Job', 'Other']);
  });
  it('falls back to Other for anything unknown', () => expect(kindLabel('mystery')).toBe('Other'));
});

describe('workspaceLabel', () => {
  it('leads with the name and keeps the id tail, so two "analytics-prod" workspaces stay distinct', () => {
    expect(workspaceLabel('1234567890126141', 'analytics-prod')).toBe('analytics-prod · …6141');
    expect(workspaceLabel('1234567890121443', 'analytics-prod')).toBe('analytics-prod · …1443');
  });
  it('falls back to the id when the name is unknown', () => expect(workspaceLabel('1234567890121286', null)).toBe('1234567890121286'));
});

describe('idTail / tailFor', () => {
  it('keeps the last 4 id characters, ignoring dashes', () => {
    expect(idTail('18bff4d1-6a05-4b25-abba-427c094eec70')).toBe('…ec70');
    expect(idTail('1130-232010-xbe1ep76')).toBe('…ep76');
  });
  it('adds a tail only when a real name replaced the id', () => {
    expect(tailFor('cost-explorer', '18bff4d1-6a05-4b25-abba-427c094eec70')).toBe('…ec70');
    expect(tailFor('e2b35f4a963303c2', 'e2b35f4a963303c2')).toBeUndefined();   // no name found: the id is already shown
    expect(tailFor('Apps', undefined)).toBeUndefined();
  });
});

describe('resourceName', () => {
  it('keeps a resolved name with its id tail', () =>
    expect(resourceName('warehouse', 'Starter', '2216578791d2c877')).toEqual({ text: 'Starter', tail: '…c877' }));
  it('says "Unnamed" when no name was found, with the id on hover', () => {
    const n = resourceName('pipeline', 'b77bf549-ba04-4ae1-abf8-68e256d6edcc', 'b77bf549-ba04-4ae1-abf8-68e256d6edcc');
    expect(n.text).toBe('Unnamed pipeline');
    expect(n.tail).toBe('…edcc');
    expect(n.hint).toContain('b77bf549-ba04-4ae1-abf8-68e256d6edcc');
  });
  it('leaves endpoints and products alone (their id is their name)', () => {
    expect(resourceName('endpoint', 'my-endpoint', 'my-endpoint')).toEqual({ text: 'my-endpoint', tail: undefined });
    expect(resourceName('product', 'LAKEBASE', 'LAKEBASE')).toEqual({ text: 'LAKEBASE', tail: undefined });
  });
  it('names Genie surfaces, and labels agents by id', () => {
    expect(resourceName('genie', 'GENIE_CODE', 'GENIE_CODE')).toEqual({ text: 'Genie Code' });
    expect(resourceName('genie', '01f1ec5253ac1bc8', '01f1ec5253ac1bc8').text).toBe('Genie agent');
  });
  it('says "Unnamed Lakebase project" when the audit log has no name for it', () =>
    expect(resourceName('lakebase', 'f3b60548-e27b', 'f3b60548-e27b').text).toBe('Unnamed Lakebase project'));
  it('shows a notebook by file name, with the path on hover', () =>
    expect(resourceName('notebook', '/Users/a@b.com/demo/Runbook', '118')).toEqual({ text: 'Runbook', hint: '/Users/a@b.com/demo/Runbook' }));
});

describe('skuLabel', () => {
  it('drops the tier and moves the region to the tail', () => {
    expect(skuLabel('ENTERPRISE_ALL_PURPOSE_SERVERLESS_COMPUTE_US_WEST_OREGON')).toEqual({ text: 'All Purpose Serverless Compute', tail: 'US West Oregon' });
    expect(skuLabel('INTERNET_EGRESS_FROM_US_EAST_N_VIRGINIA')).toEqual({ text: 'Internet Egress', tail: 'US East N Virginia' });
    expect(skuLabel('ENTERPRISE_SERVERLESS_SQL_COMPUTE_US_EAST_N_VIRGINIA').text).toBe('Serverless SQL Compute');
  });
  it('handles SKUs with no region, and leaves non-codes alone', () => {
    expect(skuLabel('ENTERPRISE_JOBS_COMPUTE')).toEqual({ text: 'Jobs Compute' });
    expect(skuLabel('PREMIUM_DLT_CORE_COMPUTE_(PHOTON)')).toEqual({ text: 'DLT Core Compute Photon' });
    expect(skuLabel('(no SKU)')).toEqual({ text: '(no SKU)' });
  });
});

describe('runLabel', () => {
  it('labels a run by the hour it first billed, with the run id on hover', () => {
    const r = runLabel('259668489329142', '2026-12-03 14:00:00');
    expect(r.text).toBe('Dec 3, 14:00 UTC');
    expect(r.tail).toBe('…9142');
    expect(r.hint).toContain('259668489329142');
  });
  it('keeps the key when it is not a run id (a SKU) or has no time', () => {
    expect(runLabel('ENTERPRISE_JOBS_COMPUTE', '2026-12-03 14:00:00')).toEqual({ text: 'ENTERPRISE_JOBS_COMPUTE' });
    expect(runLabel('123', null)).toEqual({ text: '123' });
  });
});

describe('labelForSplitKey with prefixed tag keys', () => {
  it('splits at the first ": " so a key like data:cost_service stays whole', () =>
    expect(labelForSplitKey('data:cost_service: ads')).toEqual({ label: 'data:cost_service · ads', kind: 'tag' }));
});
