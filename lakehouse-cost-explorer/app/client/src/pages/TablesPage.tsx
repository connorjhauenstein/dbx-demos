import { useState } from 'react';
import { ExportButton } from '../components/ExportButton';
import { hasStorageCost, TABLE_COLUMNS, TablesView, UpstreamView, WritersDrawerView } from '../components/TablesView';
import { useTables, useTableUpstream, useTableWriters } from '../data/useTables';
import { useFilters, type Filters } from '../data/url-state';
import type { ChildRow } from '../data/nodes';
import { Card } from '../components/Card';

function Writers({ filters, table, breakdown, onOpen, onClose }: { filters: Filters; table: string; breakdown?: ChildRow; onOpen: (t: string) => void; onClose: () => void }) {
  return (
    <WritersDrawerView table={table} breakdown={breakdown} {...useTableWriters(filters, table)} onClose={onClose}>
      <UpstreamView {...useTableUpstream(filters, table)} onOpen={onOpen} />
    </WritersDrawerView>
  );
}

export function TablesPage() {
  const [filters] = useFilters();
  const [open, setOpen] = useState<string | null>(null);
  const { rows, loading, error } = useTables(filters);
  return (
    <Card title="Tables" subtitle="Click a table to see what writes it and what powers it"
      actions={<ExportButton filename={`table-cost_${filters.from}_${filters.to}.csv`} columns={hasStorageCost(rows) ? TABLE_COLUMNS : TABLE_COLUMNS.filter((c) => c.key !== 'storage_usd')}
        rows={rows.map((r) => ({ ...r.raw, label: r.label, usd: r.usd }))} disabled={loading} />}>
      <TablesView rows={rows} loading={loading} error={error} onOpen={setOpen} />
      {open && <Writers filters={filters} table={open} breakdown={rows.find((r) => r.key === open)} onOpen={setOpen} onClose={() => setOpen(null)} />}
    </Card>
  );
}
