import { Fragment, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, CornerDownRight } from 'lucide-react';
import { Callout, Skeleton, Tip } from './ui/kit';
import { useAppConfig } from '../data/config';
import { childRef, MORE_KEY, type ChildRow, type NodeRef } from '../data/nodes';
import { describeRow, type RowDescription } from '../data/rowLabel';
import { useChildren } from '../data/useChildren';
import type { Filters } from '../data/url-state';
import { pct, usd } from '../lib/format';

export type TreeLevelViewProps = {
  rows: ChildRow[]; loading: boolean; error: string | null; depth: number;
  describe: (r: ChildRow) => RowDescription;
  canExpand: (r: ChildRow) => boolean;
  renderChildren: (r: ChildRow) => ReactNode;
  onFocus: (r: ChildRow) => void;
  onLeaf: (r: ChildRow) => void;
  onRetry: () => void;
};

/** One level of the tree. Clicking a row's name expands it (or opens details on a leaf); the trailing › makes it the new starting point. */
export function TreeLevelView({ rows, loading, error, depth, describe, canExpand, renderChildren, onFocus, onLeaf, onRetry }: TreeLevelViewProps) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const indent = { paddingLeft: depth * 20 };
  if (error) {
    return <tr><td colSpan={3}><div style={{ ...indent, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Callout title="Could not load this level">{error}</Callout>
      <div><button type="button" className="btn" onClick={onRetry}>Retry</button></div>
    </div></td></tr>;
  }
  if (loading) return <tr><td colSpan={3}><div style={indent}><Skeleton lines={3} /></div></td></tr>;
  if (rows.length === 0) return <tr><td colSpan={3}><div style={indent} className="muted">No cost in this range.</div></td></tr>;
  const total = rows.reduce((s, r) => s + r.usd, 0);
  const toggle = (k: string) => setOpen((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  return <>{rows.map((r) => {
    const expandable = canExpand(r);
    const isOpen = open.has(r.key);
    const share = total > 0 ? Math.max(0, r.usd / total) : 0;
    const d = describe(r);
    return (
      <Fragment key={r.key}>
        <tr>
          <td className="fill">
            <div className="name" style={indent}>
              {/* the chevron toggles the row too (the name already does; keyboard users reach it there, so no extra tab stop) */}
              {expandable
                ? <button type="button" className="chev" tabIndex={-1} aria-hidden onClick={() => toggle(r.key)}>
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                : <span style={{ width: 18, flex: 'none' }} />}
              {r.key === MORE_KEY
                ? <span className="muted">{d.text}</span>
                : (
                  <Tip onlyIfTruncated={!d.hint} text={d.hint ?? (d.tail ? `${d.text} · ${d.tail}` : d.text)}>
                    <button type="button" className="linkish ellipsis" aria-expanded={expandable ? isOpen : undefined}
                      aria-label={`${expandable ? (isOpen ? 'Collapse' : 'Expand') : 'Details for'} ${d.type ? `${d.type} ` : ''}${d.text}`}
                      onClick={() => (expandable ? toggle(r.key) : onLeaf(r))}>
                      {d.type && <span className="tag" style={{ marginRight: 6 }}>{d.type}</span>}
                      {d.text}{d.tail && <span className="muted"> · {d.tail}</span>}
                    </button>
                  </Tip>
                )}
              {d.note && <span className="muted xs">· {d.note}</span>}
            </div>
          </td>
          <td className="r"><span className="num">{usd(r.usd)}</span></td>
          <td className="r">
            <span className="share">
              <span className="track" aria-hidden><i style={{ width: `${share * 100}%` }} /></span>
              <span className="num" style={{ minWidth: 48 }}>{pct(r.usd, total)}</span>
              {expandable
                ? <Tip text="Make this the starting point"><button type="button" className="btn quiet" aria-label={`Make ${d.text} the starting point`} onClick={() => onFocus(r)}><CornerDownRight size={14} /></button></Tip>
                : <span style={{ width: 26, display: 'inline-block' }} />}
            </span>
          </td>
        </tr>
        {isOpen && renderChildren(r)}
      </Fragment>
    );
  })}</>;
}

type LevelProps = { node: NodeRef; filters: Filters; depth: number; onFocus: (n: NodeRef) => void; onLeaf: (r: ChildRow, parent: NodeRef) => void };

function CostLevel(props: LevelProps) {
  const [attempt, setAttempt] = useState(0);
  return <CostLevelInner key={attempt} {...props} onRetry={() => setAttempt((a) => a + 1)} />;
}

function CostLevelInner({ node, filters, depth, onFocus, onLeaf, onRetry }: LevelProps & { onRetry: () => void }) {
  const cfg = useAppConfig();
  const { rows, loading, error } = useChildren(node, filters);
  const levels = cfg.levels.length;
  return <TreeLevelView rows={rows} loading={loading} error={error} depth={depth}
    describe={(r) => describeRow(node, r, levels)}
    canExpand={(r) => childRef(node, r, levels) !== null}
    renderChildren={(r) => <CostLevel node={childRef(node, r, levels)!} filters={filters} depth={depth + 1} onFocus={onFocus} onLeaf={onLeaf} />}
    onFocus={(r) => { const c = childRef(node, r, levels); if (c) onFocus(c); }}
    onLeaf={(r) => onLeaf(r, node)} onRetry={onRetry} />;
}

export function CostTreeFrame({ children }: { children: ReactNode }) {
  return (
    <div className="table-wrap">
      <table className="dtable">
        <thead><tr><th>Name</th><th className="r">Cost</th><th className="r">Share of this level</th></tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function CostTree({ root, filters, onFocus, onLeaf }: { root: NodeRef; filters: Filters; onFocus: (n: NodeRef) => void; onLeaf: (r: ChildRow, parent: NodeRef) => void }) {
  return <CostTreeFrame><CostLevel node={root} filters={filters} depth={0} onFocus={onFocus} onLeaf={onLeaf} /></CostTreeFrame>;
}
