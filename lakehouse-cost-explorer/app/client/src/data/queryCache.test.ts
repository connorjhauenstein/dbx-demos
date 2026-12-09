import { describe, expect, it } from 'vitest';
import { QueryCache } from './queryCache';

describe('QueryCache', () => {
  it('returns a stored result until it is older than the TTL', () => {
    const c = new QueryCache();
    c.set('summary|day=2026-12-06', [{ usd: 9.31 }], 1_000);
    expect(c.get('summary|day=2026-12-06', 60_000, 30_000)).toEqual([{ usd: 9.31 }]);
    expect(c.get('summary|day=2026-12-06', 60_000, 62_000)).toBeUndefined();
    expect(c.size).toBe(0);   // expired entries are dropped
  });
  it('misses on a different key (other day, range or workspace)', () => {
    const c = new QueryCache();
    c.set('a', 1);
    expect(c.get('b', 60_000)).toBeUndefined();
  });
  it('evicts the least recently used entry past its size limit', () => {
    const c = new QueryCache(2);
    c.set('a', 1, 0); c.set('b', 2, 0);
    c.get('a', 60_000, 1);           // a is now the most recently used
    c.set('c', 3, 2);
    expect(c.get('a', 60_000, 3)).toBe(1);
    expect(c.get('b', 60_000, 3)).toBeUndefined();
    expect(c.get('c', 60_000, 3)).toBe(3);
  });
});
