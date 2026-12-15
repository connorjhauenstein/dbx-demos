import { describe, expect, it } from 'vitest';
import { describeRow } from './rowLabel';
import type { ChildRow, NodeRef } from './nodes';

const row = (key: string, label = key, raw: Record<string, unknown> = {}): ChildRow => ({ key, label, usd: 1, dbus: 1, n: 1, raw });
const tags: NodeRef = { kind: 'tags', path: [], product: '' };
const products: NodeRef = { kind: 'products', path: [], product: '' };
const wh: NodeRef = { kind: 'resource', view: 'tag', path: [], product: '', workspaceId: 'w', resourceType: 'warehouse', resourceId: 'x', label: 'dbt' };
const job: NodeRef = { ...wh, resourceType: 'job' };
const split: NodeRef = { kind: 'split', view: 'tag', path: [], product: '', workspaceId: 'w', warehouseId: 'x', warehouseLabel: 'dbt', splitKey: 'k' };

describe('describeRow', () => {
  it('shows tag groups as-is', () => expect(describeRow(tags, row('data-platform'), 2)).toEqual({ text: 'data-platform' }));
  it('types resources by plain name', () =>
    expect(describeRow({ kind: 'tags', path: ['a', 'b'], product: '' }, row('w:j1', 'nightly', { resource_type: 'job' }), 2)).toEqual({ type: 'Job', text: 'nightly' }));
  it('title-cases products', () => expect(describeRow(products, row('VECTOR_SEARCH', 'VECTOR_SEARCH'), 2)).toEqual({ text: 'Vector Search' }));
  it('turns warehouse children into plain split labels', () => {
    expect(describeRow(wh, row('Idle'), 2)).toEqual({ text: 'Idle time' });
    expect(describeRow(wh, row('@@dbt_model_name: fct'), 2)).toEqual({ text: 'dbt model · fct' });
  });
  it('says how a failed or cancelled run ended', () => {
    expect(describeRow(job, row('123456', '123456', { result_state: 'ERROR' }), 2).note).toBe('failed (error)');
    expect(describeRow(job, row('123457', '123457', { result_state: 'SUCCEEDED' }), 2).note).toBeUndefined();
  });
  it('labels job children as runs', () => expect(describeRow(job, row('123456'), 2)).toEqual({ type: 'Run', text: '123456' }));
  it('leaves query rows (statement text) alone', () => expect(describeRow(split, row('s1', 'select 1'), 2)).toEqual({ type: 'Query', text: 'select 1' }));
  it('adds the driven-warehouse note for jobs that drove warehouse queries', () =>
    expect(describeRow(tags, row('w:j', 'dbt_build', { resource_type: 'job', driven_usd: 320 }), 0).note).toMatch(/\$320/));
});
