// The app's small set of controls, styled by index.css.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowDown, ArrowUp, ChevronsUpDown, Info, X, XCircle } from 'lucide-react';

/** Concentric circles: the app mark, and the only place the brand purple appears. */
export function Mark() {
  return (
    <svg width="20" height="20" viewBox="0 0 26 26" aria-hidden style={{ flex: 'none' }}>
      <circle cx="13" cy="13" r="11.5" fill="none" stroke="var(--brand)" strokeOpacity="0.35" strokeWidth="2" />
      <circle cx="13" cy="13" r="6.5" fill="none" stroke="var(--brand)" strokeWidth="2" />
      <circle cx="13" cy="13" r="2.5" fill="var(--brand)" />
    </svg>
  );
}

/** A two-or-more-way switch (range, grouping, list/net). */
export function Seg<T extends string>({ value, options, onChange, label }: {
  value: T; options: readonly { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className={o.value === value ? 'on' : undefined} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';

/** A small status chip. `onClose` adds an × (used for the selected-day chip). */
export function Pill({ tone = 'neutral', dot = true, children, onClose, closeLabel }: {
  tone?: Tone; dot?: boolean; children: ReactNode; onClose?: () => void; closeLabel?: string;
}) {
  return (
    <span className={`pill ${tone === 'neutral' ? '' : tone}`}>
      {dot && <span className="dot" aria-hidden />}
      {children}
      {onClose && <button type="button" aria-label={closeLabel ?? 'Remove'} onClick={onClose}><X size={13} /></button>}
    </span>
  );
}

/** An inline message box: errors, warnings, or neutral notes. */
export function Callout({ tone = 'err', title, children }: { tone?: 'err' | 'warn' | 'info'; title: ReactNode; children?: ReactNode }) {
  const Icon = tone === 'err' ? XCircle : tone === 'warn' ? AlertTriangle : Info;
  return (
    <div className={`callout ${tone}`} role={tone === 'err' ? 'alert' : 'status'}>
      <Icon size={15} />
      <div style={{ minWidth: 0 }}><b>{title}</b>{children && <div>{children}</div>}</div>
    </div>
  );
}

/** Loading placeholder bars. */
export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="skeleton-lines" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => <div key={i} className="skeleton" style={{ width: `${[92, 78, 86, 70][i % 4]}%` }} />)}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children}{action}</div>;
}

/** A right-hand panel over a dimmed page. Escape or a click outside closes it. */
export function Drawer({ open, title, onClose, children }: { open: boolean; title: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="scrim" onMouseDown={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="drawer-head">
          <h2 className="ellipsis">{title}</h2>
          <button type="button" className="btn quiet" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  );
}

/** A sortable table header cell. */
export function SortTh({ label, dir, onSort, right }: { label: string; dir: 'asc' | 'desc' | 'none'; onSort: () => void; right?: boolean }) {
  const Icon = dir === 'asc' ? ArrowUp : dir === 'desc' ? ArrowDown : ChevronsUpDown;
  return (
    <th className={right ? 'r' : undefined} aria-sort={dir === 'none' ? 'none' : dir === 'asc' ? 'ascending' : 'descending'}>
      <button type="button" className="sort" onClick={onSort}>{label}<Icon size={12} aria-hidden /></button>
    </th>
  );
}

/** The app's tooltip: themed (light in light mode), shown on hover and keyboard focus, placed below the target and kept on screen.
 *  With `onlyIfTruncated`, it appears only when the target's text is cut off (used for long names). */
export function Tip({ text, children, onlyIfTruncated, className }: { text: ReactNode; children: ReactNode; onlyIfTruncated?: boolean; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const show = () => {
    const el = ref.current;
    if (!el) return;
    const target = (onlyIfTruncated ? el.querySelector('.ellipsis') : null) ?? el;
    if (onlyIfTruncated && target.scrollWidth <= target.clientWidth) return;
    const r = el.getBoundingClientRect();
    setPos({ x: Math.min(Math.max(r.left + r.width / 2, 160), window.innerWidth - 160), y: r.bottom + 6 });
  };
  const hide = () => setPos(null);
  return (
    <span ref={ref} className={className} style={{ minWidth: 0, display: 'inline-flex', maxWidth: '100%' }}
      onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {pos && createPortal(<span role="tooltip" className="tip-body" style={{ left: pos.x, top: pos.y }}>{text}</span>, document.body)}
    </span>
  );
}
