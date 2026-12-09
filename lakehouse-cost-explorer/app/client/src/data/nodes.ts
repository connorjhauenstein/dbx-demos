import { z } from 'zod';
import { resourceName, skuLabel } from './labels';

export const MORE_KEY = '__more__';
export const IDLE_KEY = 'Idle';

// sku: '' = every SKU (older bookmarks have no sku and read as all)
const base = { path: z.array(z.string()), product: z.string(), sku: z.string().default('') };
const view = z.enum(['tag', 'resource']);
export const NodeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('tags'), ...base }),
  z.object({ kind: z.literal('products'), ...base }),
  z.object({ kind: z.literal('product'), ...base }),
  z.object({ kind: z.literal('sku'), ...base }),
  z.object({ kind: z.literal('resource'), ...base, view, workspaceId: z.string(), resourceType: z.string(), resourceId: z.string(), label: z.string() }),
  z.object({ kind: z.literal('split'), ...base, view, workspaceId: z.string(), warehouseId: z.string(), warehouseLabel: z.string(), splitKey: z.string() }),
]);
export type NodeRef = z.input<typeof NodeSchema>;

export type ChildQueryKey = 'tag_children' | 'product_children' | 'sku_children' | 'resource_children' | 'node_children' | 'statement_children';
export type ChildQuery = { queryKey: ChildQueryKey; path: string[]; product: string; sku: string; extra: Record<string, string> };
export type ChildRow = { key: string; label: string; usd: number; dbus: number; n: number; raw: Record<string, unknown> };

export const TAG_ROOT: NodeRef = { kind: 'tags', path: [], product: '' };
export const PRODUCT_ROOT: NodeRef = { kind: 'products', path: [], product: '' };

export function childQueryFor(n: NodeRef, levelCount: number): ChildQuery {
  const q = (queryKey: ChildQueryKey, extra: Record<string, string> = {}): ChildQuery => ({ queryKey, path: n.path, product: n.product, sku: n.sku ?? '', extra });
  switch (n.kind) {
    case 'tags': return q(n.path.length < levelCount ? 'tag_children' : 'resource_children');
    case 'products': return q('product_children');
    case 'product': return q('sku_children');
    case 'sku': return q('resource_children');
    case 'resource': return q('node_children', { workspace_id: n.workspaceId, resource_type: n.resourceType, resource_id: n.resourceId });
    case 'split': return q('statement_children', { workspace_id: n.workspaceId, warehouse_id: n.warehouseId, split_key: n.splitKey });
  }
}

export function childRef(p: NodeRef, row: ChildRow, levelCount: number): NodeRef | null {
  if (row.key === MORE_KEY) return null;
  const resource = (v: 'tag' | 'resource'): NodeRef => ({
    kind: 'resource', view: v, path: p.path, product: p.product, sku: p.sku ?? '', workspaceId: String(row.raw.workspace_id ?? ''),
    resourceType: String(row.raw.resource_type ?? 'product'), resourceId: String(row.raw.resource_id ?? row.key), label: row.label,
  });
  switch (p.kind) {
    case 'tags': return p.path.length < levelCount ? { kind: 'tags', path: [...p.path, row.key], product: '' } : resource('tag');
    case 'products': return { kind: 'product', path: [], product: row.key };
    case 'product': return { kind: 'sku', path: [], product: p.product, sku: row.key };
    case 'sku': return resource('resource');
    case 'resource':
      if (p.resourceType !== 'warehouse' || row.key === IDLE_KEY) return null;
      return { kind: 'split', view: p.view, path: p.path, product: p.product, sku: p.sku ?? '', workspaceId: p.workspaceId, warehouseId: p.resourceId, warehouseLabel: p.label, splitKey: row.key };
    case 'split': return null;
  }
}

export const encodeNode = (n: NodeRef) => JSON.stringify(n);

export function decodeNode(s: string | null): NodeRef | null {
  if (!s) return null;
  try {
    const r = NodeSchema.safeParse(JSON.parse(s));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export function breadcrumbs(n: NodeRef, levelKeys: string[]): { label: string; node: NodeRef }[] {
  const tagCrumbs = (path: string[]) => [
    { label: 'All', node: TAG_ROOT },
    ...path.map((v, i) => ({ label: `${levelKeys[i] ?? `level ${i + 1}`}: ${v}`, node: { kind: 'tags', path: path.slice(0, i + 1), product: '' } as NodeRef })),
  ];
  const productCrumbs = (product: string, sku = '') => [
    { label: 'All products', node: PRODUCT_ROOT },
    ...(product ? [{ label: product, node: { kind: 'product', path: [], product } as NodeRef }] : []),
    ...(product && sku ? [{ label: skuLabel(sku).text, node: { kind: 'sku', path: [], product, sku } as NodeRef }] : []),
  ];
  switch (n.kind) {
    case 'tags': return tagCrumbs(n.path);
    case 'products': return productCrumbs('');
    case 'product': return productCrumbs(n.product);
    case 'sku': return productCrumbs(n.product, n.sku);
    case 'resource': return [...(n.view === 'tag' ? tagCrumbs(n.path) : productCrumbs(n.product, n.sku)), { label: resourceName(n.resourceType, n.label, n.resourceId).text, node: n }];
    case 'split': {
      const parent: NodeRef = { kind: 'resource', view: n.view, path: n.path, product: n.product, sku: n.sku, workspaceId: n.workspaceId, resourceType: 'warehouse', resourceId: n.warehouseId, label: n.warehouseLabel };
      return [...breadcrumbs(parent, levelKeys), { label: n.splitKey, node: n }];
    }
  }
}
