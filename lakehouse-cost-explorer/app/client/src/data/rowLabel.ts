import { labelForResourceType, labelForSplitKey, productLabel, resourceName, runLabel, skuLabel } from './labels';
import type { ChildRow, NodeRef } from './nodes';
import { dbus, usd } from '../lib/format';

/** `tail` ("…ec70") follows a resolved name so same-named resources (two "Serverless Starter Warehouse"s) stay distinct; `hint` is shown on hover. */
const RUN_STATE: Record<string, string> = { FAILED: 'failed', ERROR: 'failed (error)', TIMED_OUT: 'timed out', CANCELLED: 'cancelled' };

export type RowDescription = { type?: string; text: string; tail?: string; hint?: string; note?: string };

const resourceRow = (row: ChildRow, note?: string): RowDescription => {
  const type = String(row.raw.resource_type ?? 'product');
  return { type: labelForResourceType(type).label, ...resourceName(type, row.label, row.raw.resource_id), ...(note ? { note } : {}) };
};

/** How a tree row reads: an optional plain type ("Job"), the name, and an optional muted note. `parent` is the node it is a child of. */
export function describeRow(parent: NodeRef, row: ChildRow, levelCount: number): RowDescription {
  const note = row.raw.driven_usd != null && Number(row.raw.driven_usd) > 0
    ? `ran ${usd(Number(row.raw.driven_usd))} of warehouse queries` : undefined;
  switch (parent.kind) {
    case 'products':
      return { text: productLabel(row.label) };
    case 'tags':
      if (parent.path.length < levelCount) return { text: row.label };
      return resourceRow(row, note);
    case 'product': {
      // SKU rows: how many DBUs, and the effective price per DBU on the current price basis
      const perDbu = row.dbus > 0 ? `${dbus(row.dbus)} DBU · ${usd(row.usd / row.dbus)}/DBU` : undefined;
      return { type: 'SKU', ...skuLabel(row.label), hint: row.label, ...(perDbu ? { note: perDbu } : {}) };
    }
    case 'sku':
      return resourceRow(row, note);
    case 'resource':
      if (parent.resourceType === 'warehouse') return { text: labelForSplitKey(row.key).label };
      if (parent.resourceType === 'job') {
        const ended = RUN_STATE[String((row.raw.result_state as string | null) ?? '')];
        return { type: 'Run', ...runLabel(row.label, row.raw.first_hr), ...(ended ? { note: ended } : {}) };
      }
      // other resources split by SKU (see cost_lines child_id)
      return { type: 'SKU', ...skuLabel(row.label), hint: row.label };
    case 'split':
      return { type: 'Query', text: row.label };
  }
}
