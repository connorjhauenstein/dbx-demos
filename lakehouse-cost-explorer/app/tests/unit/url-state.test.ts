import { describe, expect, it } from 'vitest';
import { clampRange, parseWorkspaces } from '../../client/src/data/url-state';

const TODAY = new Date('2026-11-12T15:00:00Z');

describe('clampRange', () => {
  it('defaults to the last N days ending today', () =>
    expect(clampRange(null, null, 30, 90, TODAY)).toEqual({ from: '2026-10-14', to: '2026-11-12', days: 30 }));
  it('clamps a range longer than max to the most recent max days', () =>
    expect(clampRange('2026-01-01', '2026-11-12', 30, 90, TODAY)).toEqual({ from: '2026-08-15', to: '2026-11-12', days: 90 }));
  it('rejects future and malformed dates', () =>
    expect(clampRange('nope', '2027-01-01', 7, 90, TODAY)).toEqual({ from: '2026-11-06', to: '2026-11-12', days: 7 }));
  it('rejects from after to', () =>
    expect(clampRange('2026-11-10', '2026-11-01', 7, 90, TODAY)).toEqual({ from: '2026-10-26', to: '2026-11-01', days: 7 }));
});

describe('parseWorkspaces (workspace multi-select)', () => {
  const cfg = ['111', '222', '333'];
  it('keeps configured ids, sorted and de-duplicated', () => expect(parseWorkspaces('333,111,333', cfg)).toBe('111,333'));
  it('drops ids outside the configuration and junk', () => expect(parseWorkspaces('111,999,abc', cfg)).toBe('111'));
  it('treats every workspace ticked, or none, as all', () => {
    expect(parseWorkspaces('111,222,333', cfg)).toBe('');
    expect(parseWorkspaces(null, cfg)).toBe('');
  });
  it('accepts any numeric id when the whole account is configured', () => expect(parseWorkspaces('5,4', ['*'])).toBe('4,5'));
});
