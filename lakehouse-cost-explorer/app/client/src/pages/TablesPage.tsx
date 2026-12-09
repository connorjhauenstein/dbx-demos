import { useState } from 'react';
import { ExportButton } from '../components/ExportButton';
import { TABLE_COLUMNS, TablesView, WritersDrawerView } from '../components/TablesView';
import { useTables, useTableWriters } from '../data/useTables';
import { useFilters, type Filters } from '../data/url-state';
import type { ChildRow } from '../data/nodes';
import { Card } from '../components/Card';

function Writers({ filters, table, breakdown, onClose }: { filters: Filters; table: string; breakdown?: ChildRow; onClose: () => void }) {
  return <WritersDrawerView table={table} breakdown={breakdown} {...useTableWriters(filters, table)} onClose={onClose} />;
}

export function TablesPage() {
  const [filters] = useFilters();
  const [open, setOpen] = useState<string | null>(null);
  const { rows, loading, error } = useTables(filters);
  return (
    <Card title="Tables" subtitle="Click a table to see what writes it"
      actions={<ExportButton filename={`table-cost_${filters.from}_${filters.to}.csv`} columns={TABLE_COLUMNS}
        rows={rows.map((r) => ({ ...r.raw, label: r.label, usd: r.usd }))} disabled={loading} />}>
      <TablesView rows={rows} loading={loading} error={error} onOpen={setOpen} />
      {open && <Writers filters={filters} table={open} breakdown={rows.find((r) => r.key === open)} onClose={() => setOpen(null)} />}
    </Card>
  );
}
