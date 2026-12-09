import { describe, expect, it } from 'vitest';
import { breadcrumbs, childQueryFor, childRef, decodeNode, encodeNode, IDLE_KEY, MORE_KEY, type ChildRow, type NodeRef } from './nodes';

const row = (key: string, raw: Record<string, unknown> = {}): ChildRow => ({ key, label: key, usd: 1, dbus: 1, n: 1, raw });
const root: NodeRef = { kind: 'tags', path: [], product: '' };

describe('childQueryFor', () => {
  it('walks tag levels, then resources', () => {
    expect(childQueryFor(root, 2).queryKey).toBe('tag_children');
    expect(childQueryFor({ kind: 'tags', path: ['a', 'b'], product: '' }, 2)).toMatchObject({ queryKey: 'resource_children', path: ['a', 'b'] });
  });
  it('goes straight to resources when no levels are configured (Review Focus 5)', () => {
    expect(childQueryFor(root, 0).queryKey).toBe('resource_children');
  });
  it('routes resource and split nodes with their extra params', () => {
    const wh: NodeRef = { kind: 'resource', view: 'tag', path: ['a'], product: '', workspaceId: 'ws1', resourceType: 'warehouse', resourceId: 'w1', label: 'dbt' };
    expect(childQueryFor(wh, 1)).toEqual({ queryKey: 'node_children', path: ['a'], product: '', sku: '', extra: { workspace_id: 'ws1', resource_type: 'warehouse', resource_id: 'w1' } });
    const split: NodeRef = { kind: 'split', view: 'tag', path: ['a'], product: '', workspaceId: 'ws1', warehouseId: 'w1', warehouseLabel: 'dbt', splitKey: 'cost_service: orders' };
    expect(childQueryFor(split, 1).extra).toEqual({ workspace_id: 'ws1', warehouse_id: 'w1', split_key: 'cost_service: orders' });
  });
});

describe('childRef', () => {
  it('never expands the capped remainder row', () => expect(childRef(root, row(MORE_KEY), 2)).toBeNull());
  it('descends tag levels', () => expect(childRef(root, row('product'), 2)).toEqual({ kind: 'tags', path: ['product'], product: '' }));
  it('turns resource rows into resource nodes keyed by workspace (same id can exist in several workspaces)', () =>
    expect(childRef({ kind: 'tags', path: ['a'], product: '' }, row('ws9:w1', { resource_type: 'warehouse', resource_id: 'w1', workspace_id: 'ws9' }), 1))
      .toMatchObject({ kind: 'resource', resourceType: 'warehouse', resourceId: 'w1', workspaceId: 'ws9', path: ['a'], view: 'tag' }));
  it('warehouse children are splits except Idle; job children are leaves', () => {
    const wh: NodeRef = { kind: 'resource', view: 'resource', path: [], product: 'SQL', workspaceId: 'ws1', resourceType: 'warehouse', resourceId: 'w1', label: 'dbt' };
    expect(childRef(wh, row(IDLE_KEY), 0)).toBeNull();
    expect(childRef(wh, row('cost_service: orders'), 0)).toMatchObject({ kind: 'split', workspaceId: 'ws1', warehouseId: 'w1', splitKey: 'cost_service: orders' });
    const job: NodeRef = { ...wh, resourceType: 'job', resourceId: 'j1' };
    expect(childRef(job, row('run-1'), 0)).toBeNull();
  });
});

describe('URL encoding (Review Focus 2)', () => {
  it('round-trips values with commas, quotes and slashes', () => {
    const n: NodeRef = { kind: 'tags', path: ['R&D, "EMEA"', 'a/b'], product: '' };
    const qs = new URLSearchParams({ n: encodeNode(n) }).toString();
    expect(decodeNode(new URLSearchParams(qs).get('n'))).toEqual({ ...n, sku: '' });   // links from before the SKU level read as all SKUs
  });
  it('rejects garbage', () => {
    expect(decodeNode('{"kind":"nope"}')).toBeNull();
    expect(decodeNode('not json')).toBeNull();
    expect(decodeNode(null)).toBeNull();
  });
});

describe('breadcrumbs', () => {
  it('labels tag levels with their keys and ends at the split', () => {
    const split: NodeRef = { kind: 'split', view: 'tag', path: ['product'], product: '', workspaceId: 'ws1', warehouseId: 'w1', warehouseLabel: 'dbt_shared', splitKey: 'cost_service: orders' };
    expect(breadcrumbs(split, ['cost_function', 'cost_service']).map((b) => b.label))
      .toEqual(['All', 'cost_function: product', 'dbt_shared', 'cost_service: orders']);
  });
});

describe('SKU level (Product → SKU → resource)', () => {
  const product: NodeRef = { kind: 'product', path: [], product: 'JOBS' };
  it('lists SKUs under a product, then resources under a SKU, scoped to that SKU', () => {
    expect(childQueryFor(product, 2)).toMatchObject({ queryKey: 'sku_children', product: 'JOBS', sku: '' });
    const sku = childRef(product, row('PREMIUM_JOBS_SERVERLESS_COMPUTE_US_EAST'), 2);
    expect(sku).toEqual({ kind: 'sku', path: [], product: 'JOBS', sku: 'PREMIUM_JOBS_SERVERLESS_COMPUTE_US_EAST' });
    expect(childQueryFor(sku!, 2)).toMatchObject({ queryKey: 'resource_children', product: 'JOBS', sku: 'PREMIUM_JOBS_SERVERLESS_COMPUTE_US_EAST' });
  });
  it('keeps the SKU on the resources and query splits below it, so their totals add up to the SKU', () => {
    const sku: NodeRef = { kind: 'sku', path: [], product: 'SQL', sku: 'SERVERLESS_SQL' };
    const wh = childRef(sku, row('ws1:w1', { resource_type: 'warehouse', resource_id: 'w1', workspace_id: 'ws1' }), 2)!;
    expect(wh).toMatchObject({ kind: 'resource', product: 'SQL', sku: 'SERVERLESS_SQL' });
    expect(childQueryFor(wh, 2)).toMatchObject({ queryKey: 'node_children', sku: 'SERVERLESS_SQL' });
    expect(childRef(wh, row('client: Databricks CLI'), 2)).toMatchObject({ kind: 'split', sku: 'SERVERLESS_SQL' });
  });
  it('shows the SKU in the breadcrumb trail', () => {
    const sku: NodeRef = { kind: 'sku', path: [], product: 'SQL', sku: 'SERVERLESS_SQL' };
    expect(breadcrumbs(sku, []).map((c) => c.label)).toEqual(['All products', 'SQL', 'Serverless SQL']);
  });
});
