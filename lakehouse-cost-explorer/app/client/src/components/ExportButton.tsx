import { Download } from 'lucide-react';
import { downloadCsv, toCsv, type CsvColumn } from '../data/csv';

export function ExportButton({ filename, columns, rows, disabled }: { filename: string; columns: CsvColumn[]; rows: Record<string, unknown>[]; disabled?: boolean }) {
  return (
    <button type="button" className="btn" disabled={disabled || rows.length === 0} onClick={() => downloadCsv(filename, toCsv(columns, rows))}>
      <Download size={14} aria-hidden /> Export CSV
    </button>
  );
}
