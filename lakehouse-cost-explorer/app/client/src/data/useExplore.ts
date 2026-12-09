import { useNavigate, useLocation } from 'react-router';
import { encodeNode, type NodeRef } from './nodes';
import { resourceNodeForTopRow } from './useTop';

/** Navigates to Explore focused on `node`, keeping the date range / workspace and dropping other screens' filters. */
export function useOpenInExplore() {
  const navigate = useNavigate();
  const loc = useLocation();
  /** `day` (the Overview's clicked day) opens Explore on that single day. */
  return (node: NodeRef, day?: string | null) => {
    const sp = new URLSearchParams(loc.search);
    for (const k of ['wh', 'by', 'split', 'q', 'day']) sp.delete(k);
    if (day) { sp.set('from', day); sp.set('to', day); }
    sp.set('n', encodeNode(node));
    navigate(`/explore?${sp.toString()}`);
  };
}

/** The Explore node for the warehouse a query ran on. */
export const warehouseNodeForQuery = (raw: Record<string, unknown>): NodeRef =>
  resourceNodeForTopRow('warehouse', { label: String(raw.warehouse_name ?? ''), raw: { workspace_id: raw.workspace_id, resource_id: raw.warehouse_id } });
