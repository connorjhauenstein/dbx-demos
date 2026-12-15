import { Fragment, isValidElement } from 'react';
import { ExternalLink } from 'lucide-react';
import { Drawer } from './ui/kit';
import { RunBy } from './RunBy';
import { QueryStatus } from './QueriesTable';
import type { ChildRow, NodeRef } from '../data/nodes';
import { costSourceLabel, idTail, kindLabel, labelForSplitKey } from '../data/labels';
import { dbus, usd } from '../lib/format';

export type Leaf = { row: ChildRow; parent: NodeRef };

// eslint-disable-next-line react-refresh/only-export-components
export function leafLink(host: string, leaf: Leaf): { href: string; text: string } | null {
  const p = leaf.parent;
  if (p.kind === 'split') return { href: `${host}/sql/history?queryId=${encodeURIComponent(leaf.row.key)}`, text: 'Open query profile' };
  if (p.kind === 'resource' && p.resourceType === 'job' && leaf.row.raw.first_hr) return { href: `${host}/jobs/${encodeURIComponent(p.resourceId)}/runs/${encodeURIComponent(leaf.row.key)}`, text: 'Open job run' };
  if (p.kind === 'resource' && p.resourceType === 'warehouse') return { href: `${host}/sql/warehouses/${encodeURIComponent(p.resourceId)}`, text: 'Open warehouse' };
  return null;
}

const METHOD_ATTRIBUTED = "Databricks attributes this query its share of the warehouse's active usage (system.billing.attributed_cost); "
  + "the app charges that share of the hour's bill at your account's prices. The rest of the hour is shown as Idle, so lines still add up to the bill.";
const METHOD = "A warehouse-hour's billed cost is charged to its queries only for the time they were executing (overlapping queries count once), "
  + "split between them by compute (task time). The rest of the hour is shown as Idle. It is an estimate: billing records the warehouse, not individual queries.";

export function DetailDrawer({ leaf, host, onClose, onOpenInExplore }: {
  leaf: Leaf | null; host: string; onClose: () => void; onOpenInExplore?: (leaf: Leaf) => void;
}) {
  const link = leaf ? leafLink(host, leaf) : null;
  const raw = leaf?.row.raw ?? {};
  const isQuery = leaf?.parent.kind === 'split';
  const facts = (leaf ? [
    [raw.cost_source === 'attributed' ? 'Cost' : 'Estimated cost', usd(leaf.row.usd)],
    ['Cost source', costSourceLabel(raw.cost_source)],
    ['DBUs', dbus(leaf.row.dbus)],
    ['Kind', raw.kind ? kindLabel(String(raw.kind)) : undefined],
    ['Warehouse', raw.warehouse_name ? `${String(raw.warehouse_name)}${raw.warehouse_id && raw.warehouse_id !== raw.warehouse_name ? ` · ${idTail(String(raw.warehouse_id))}` : ''}` : undefined],
    ['Run by', raw.executed_by ? <RunBy id={String(raw.executed_by)} appName={typeof raw.executed_by_name === 'string' ? raw.executed_by_name : null} /> : undefined],
    ['Status', raw.status ? <QueryStatus status={raw.status} error={raw.error_message} /> : undefined],
    ['Error', typeof raw.error_message === 'string' && raw.error_message ? <span className="mono xs">{raw.error_message}</span> : undefined],
    ['Started', raw.start_time ?? raw.first_hr],
    ['Task time', raw.task_ms != null ? `${(Number(raw.task_ms) / 1000).toFixed(1)} s` : undefined],
    ['Grouped under', raw.split_key ? labelForSplitKey(String(raw.split_key)).label : undefined],
    ['Client', raw.client_application],
  ] : []).filter(([, v]) => v != null && v !== '') as [string, unknown][];
  const money = new Set(['Cost', 'Estimated cost', 'DBUs', 'Task time', 'Started']);
  return (
    <Drawer open={leaf !== null} title={isQuery ? 'Query' : 'Details'} onClose={onClose}>
      {leaf && (
        <>
          {isQuery ? <pre className="code">{leaf.row.label}</pre> : <h3>{leaf.row.label}</h3>}
          <dl className="facts">
            {facts.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className={money.has(k) ? 'num' : undefined}>{isValidElement(v) ? v : String(v)}</dd></Fragment>)}
          </dl>
          <p className="small muted">{isQuery ? (raw.cost_source === 'attributed' ? METHOD_ATTRIBUTED : METHOD) : 'Costs are allocated from billing and always add up to the bill.'}</p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {link && <a className="btn" href={link.href} target="_blank" rel="noopener noreferrer">{link.text} <ExternalLink size={13} aria-hidden /></a>}
            {onOpenInExplore && <button type="button" className="btn" onClick={() => onOpenInExplore(leaf)}>Open in Explore</button>}
          </div>
        </>
      )}
    </Drawer>
  );
}
