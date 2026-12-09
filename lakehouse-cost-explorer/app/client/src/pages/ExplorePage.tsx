import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Breadcrumb } from '../components/Breadcrumb';
import { Seg } from '../components/ui/kit';
import { CostTree } from '../components/CostTree';
import { DetailDrawer, type Leaf } from '../components/DetailDrawer';
import { ExportButton } from '../components/ExportButton';
import { useAppConfig } from '../data/config';
import { breadcrumbs, PRODUCT_ROOT, TAG_ROOT, type NodeRef } from '../data/nodes';
import { useFilters } from '../data/url-state';
import { useChildren } from '../data/useChildren';

type Group = 'tags' | 'product';

const groupOf = (n: NodeRef): Group =>
  n.kind === 'tags' || ((n.kind === 'resource' || n.kind === 'split') && n.view === 'tag') ? 'tags' : 'product';

const EXPORT_COLUMNS = [{ key: 'label', header: 'Name' }, { key: 'usd', header: 'Cost' }, { key: 'dbus', header: 'DBUs' }, { key: 'driven_usd', header: 'Warehouse queries run' }];

export function ExplorePage() {
  const cfg = useAppConfig();
  const [filters, setFilters] = useFilters();
  const [sp, setSp] = useSearchParams();
  const [leaf, setLeaf] = useState<Leaf | null>(null);
  const hasTags = cfg.levels.length > 0;

  // The focused node decides the grouping; otherwise the ?g= choice; otherwise your tags (when configured).
  const asked = sp.get('g');
  const group: Group = !hasTags ? 'product' : filters.node ? groupOf(filters.node) : asked === 'product' ? 'product' : 'tags';
  const root = group === 'tags' ? TAG_ROOT : PRODUCT_ROOT;
  const focus = filters.node && groupOf(filters.node) === group ? filters.node : root;
  const { rows: focusRows, loading: focusLoading } = useChildren(focus, filters);

  const go = (n: NodeRef) => setFilters({ node: n === root ? null : n });
  const switchGroup = (g: Group) => setSp((prev) => { const out = new URLSearchParams(prev); out.set('g', g); out.delete('n'); return out; });

  return (
    <section className="panel">
      <div className="panel-head" style={{ alignItems: 'center' }}>
        <Breadcrumb crumbs={breadcrumbs(focus, cfg.levels.map((l) => l.key))} onNavigate={go} />
        <div className="actions">
          {hasTags && (
            <Seg label="Group by" value={group} onChange={switchGroup}
              options={[{ value: 'tags', label: 'Your tags' }, { value: 'product', label: 'Product' }] as const} />
          )}
          <ExportButton filename={`cost_${filters.from}_${filters.to}.csv`} columns={EXPORT_COLUMNS} disabled={focusLoading}
            rows={focusRows.map((r) => ({ ...r.raw, label: r.label, usd: r.usd, dbus: r.dbus }))} />
        </div>
      </div>
      <CostTree key={JSON.stringify(focus)} root={focus} filters={filters} onFocus={go} onLeaf={(row, parent) => setLeaf({ row, parent })} />
      <DetailDrawer leaf={leaf} host={cfg.workspaceHost} onClose={() => setLeaf(null)} />
    </section>
  );
}
