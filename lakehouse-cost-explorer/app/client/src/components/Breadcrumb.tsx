import type { NodeRef } from '../data/nodes';

export function Breadcrumb({ crumbs, onNavigate }: { crumbs: { label: string; node: NodeRef }[]; onNavigate: (n: NodeRef) => void }) {
  return (
    <nav aria-label="Breadcrumb" className="crumbs">
      {crumbs.map((c, i) => (
        <span key={`${i}-${c.label}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {i > 0 && <span className="sep" aria-hidden>/</span>}
          {i === crumbs.length - 1
            ? <span aria-current="page">{c.label}</span>
            : <button type="button" className="linkish" onClick={() => onNavigate(c.node)}>{c.label}</button>}
        </span>
      ))}
    </nav>
  );
}
