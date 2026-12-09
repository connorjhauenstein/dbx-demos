import { describe, expect, it } from 'vitest';
import { MORE_KEY, type ChildRow } from './nodes';
import { nextSort, sortRows, type SortState } from './sort';

const row = (key: string, label: string, usd: number, raw: Record<string, unknown> = {}): ChildRow => ({ key, label, usd, dbus: 0, n: 0, raw });
type Col = 'label' | 'usd' | 'when';
const get = (r: ChildRow, c: Col) => (c === 'label' ? r.label : c === 'usd' ? r.usd : (r.raw.when as string | undefined));

describe('nextSort', () => {
  it('starts a new column descending for numbers and ascending for text', () => {
    expect(nextSort(null, 'usd', 'desc')).toEqual({ column: 'usd', dir: 'desc' });
    expect(nextSort(null, 'label', 'asc')).toEqual({ column: 'label', dir: 'asc' });
  });
  it('toggles direction on the same column and clears on a third click', () => {
    const s: SortState<Col> = { column: 'usd', dir: 'desc' };
    expect(nextSort(s, 'usd', 'desc')).toEqual({ column: 'usd', dir: 'asc' });
    expect(nextSort({ column: 'usd', dir: 'asc' }, 'usd', 'desc')).toBeNull();
  });
});

describe('sortRows', () => {
  const rows = [row('a', 'beta', 5), row('b', 'Alpha', 9), row('c', 'gamma', 1, { when: '2026-11-01' }), row(MORE_KEY, '+ 3 more', 0.5)];
  it('returns the input order with no sort', () => {
    expect(sortRows(rows, null, get).map((r) => r.key)).toEqual(['a', 'b', 'c', MORE_KEY]);
  });
  it('sorts numbers both ways', () => {
    expect(sortRows(rows, { column: 'usd', dir: 'desc' }, get).map((r) => r.key)).toEqual(['b', 'a', 'c', MORE_KEY]);
    expect(sortRows(rows, { column: 'usd', dir: 'asc' }, get).map((r) => r.key)).toEqual(['c', 'a', 'b', MORE_KEY]);
  });
  it('sorts text case-insensitively', () => {
    expect(sortRows(rows, { column: 'label', dir: 'asc' }, get).map((r) => r.label)).toEqual(['Alpha', 'beta', 'gamma', '+ 3 more']);
  });
  it('keeps the "more" summary row last and puts missing values last either way', () => {
    expect(sortRows(rows, { column: 'when', dir: 'asc' }, get).map((r) => r.key)).toEqual(['c', 'a', 'b', MORE_KEY]);
    expect(sortRows(rows, { column: 'when', dir: 'desc' }, get).map((r) => r.key)).toEqual(['c', 'a', 'b', MORE_KEY]);
  });
  it('does not mutate its input', () => {
    const copy = [...rows];
    sortRows(rows, { column: 'usd', dir: 'asc' }, get);
    expect(rows).toEqual(copy);
  });
});
