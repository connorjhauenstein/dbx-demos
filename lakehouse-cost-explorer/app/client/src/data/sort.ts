import { MORE_KEY, type ChildRow } from './nodes';

export type SortDir = 'asc' | 'desc';
export type SortState<C extends string> = { column: C; dir: SortDir } | null;
export type SortValue = string | number | null | undefined;

/** Click cycle: a new column starts at `firstDir` (desc for money, asc for text), a second click flips it, a third clears. */
export function nextSort<C extends string>(current: SortState<C>, column: C, firstDir: SortDir): SortState<C> {
  if (!current || current.column !== column) return { column, dir: firstDir };
  return current.dir === firstDir ? { column, dir: firstDir === 'asc' ? 'desc' : 'asc' } : null;
}

const missing = (v: SortValue) => v === null || v === undefined || v === '';

/** Stable sort; the "+ N more" summary row and rows with no value for the column always stay at the end. */
export function sortRows<C extends string>(rows: ChildRow[], sort: SortState<C>, get: (r: ChildRow, column: C) => SortValue): ChildRow[] {
  if (!sort) return rows;
  const sign = sort.dir === 'asc' ? 1 : -1;
  const keep = rows.filter((r) => r.key !== MORE_KEY);
  const more = rows.filter((r) => r.key === MORE_KEY);
  const present = keep.filter((r) => !missing(get(r, sort.column)));
  const absent = keep.filter((r) => missing(get(r, sort.column)));
  present.sort((a, b) => {
    const x = get(a, sort.column) as string | number;
    const y = get(b, sort.column) as string | number;
    if (typeof x === 'number' && typeof y === 'number') return sign * (x - y);
    return sign * String(x).localeCompare(String(y), undefined, { sensitivity: 'base' });
  });
  return [...present, ...absent, ...more];
}
