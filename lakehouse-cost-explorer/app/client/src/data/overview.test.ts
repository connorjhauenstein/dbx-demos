import { describe, expect, it } from 'vitest';
import { reconcile } from './reconcile';
import { changePct, changeText, changeTone, dailyTotals, dayLabel, priorRange, selectedDayIn, topWithOther } from './overview';

describe('priorRange', () => {
  it('is the equal-length window ending the day before `from`', () => {
    expect(priorRange('2026-10-14', '2026-11-12')).toEqual({ from: '2026-09-14', to: '2026-10-13' });
    expect(priorRange('2026-11-06', '2026-11-12')).toEqual({ from: '2026-10-30', to: '2026-11-05' });
  });
});

describe('changePct', () => {
  it('compares in dollars and percent when the prior window is comparable', () => {
    expect(changePct(110, 100)).toEqual({ kind: 'pct', direction: 'up', delta: 10, prior: 100, pct: 10 });
    expect(changePct(90, 100)).toMatchObject({ kind: 'pct', direction: 'down', pct: -10 });
    expect(changePct(100, 100)).toMatchObject({ kind: 'pct', direction: 'flat', pct: 0 });
    expect(changePct(0, 100)).toMatchObject({ kind: 'pct', direction: 'down', pct: -100 });
  });
  it('drops the percent when the prior window is a sliver of current spend', () => {
    expect(changePct(1614, 230)).toMatchObject({ kind: 'tiny', direction: 'up', pct: null });   // was "+600%"
    expect(changePct(5, 0.5)).toMatchObject({ kind: 'tiny', pct: null });                        // under $1
  });
  it('calls spend with nothing before it "new", and is neutral with no prior at all (never NaN/Infinity)', () => {
    expect(changePct(5, 0)).toMatchObject({ kind: 'new', direction: 'up', pct: null });
    expect(changePct(0, 0)).toMatchObject({ kind: 'none', pct: null });
    expect(changePct(5, null)).toMatchObject({ kind: 'none', direction: 'none', pct: null });
  });
});

describe('changeText / changeTone', () => {
  it('leads with dollars', () => {
    expect(changeText(changePct(1500, 1300))).toBe('▲ $200.00 (+15.4%) vs prior period');
    expect(changeText(changePct(9.31, 72.7), 'prior day')).toBe('▼ $63.39 (-87.2%) vs prior day');
    expect(changeText(changePct(100, 100))).toBe('■ no change vs prior period');
  });
  it('shows the prior amount instead of a misleading percent', () => {
    expect(changeText(changePct(1614.03, 230.25))).toBe('▲ $1,383.78 vs $230.25 prior period');
    expect(changeText(changePct(5, 0))).toBe('new spend, nothing in the prior period');
    expect(changeText(changePct(5, null), 'prior day')).toBe('no prior day to compare');
  });
  it('colors only fair comparisons', () => {
    expect(changeTone(changePct(110, 100))).toBe('danger');
    expect(changeTone(changePct(90, 100))).toBe('positive');
    expect(changeTone(changePct(1614, 230))).toBe('muted');
    expect(changeTone(changePct(5, 0))).toBe('muted');
  });
});


describe('dailyTotals', () => {
  it('sums every series per day, in day order', () => {
    expect(dailyTotals([
      { day: '2026-11-02', series: 'a', usd: 2 }, { day: '2026-11-01', series: 'a', usd: 1 }, { day: '2026-11-01', series: 'b', usd: 4 },
    ])).toEqual([{ day: '2026-11-01', usd: 5 }, { day: '2026-11-02', usd: 2 }]);
  });
  it('returns an empty list for no rows', () => expect(dailyTotals([])).toEqual([]));
});

describe('topWithOther', () => {
  const rows = ['a', 'b', 'c', 'd'].map((k, i) => ({ key: k, label: k, usd: 10 - i * 2 }));
  it('keeps the top N and folds the rest into Other, with shares of the total', () => {
    const out = topWithOther(rows, 2);
    expect(out.map((r) => [r.label, r.usd])).toEqual([['a', 10], ['b', 8], ['Other', 10]]);
    expect(out.map((r) => Math.round(r.share * 100))).toEqual([36, 29, 36]);
  });
  it('adds no Other row when everything fits', () => expect(topWithOther(rows, 4).map((r) => r.label)).toEqual(['a', 'b', 'c', 'd']));
  it('handles a zero total without NaN', () => expect(topWithOther([{ key: 'x', label: 'x', usd: 0 }], 3)[0].share).toBe(0));
});

describe('selectedDayIn', () => {
  it('keeps a valid day inside the range, inclusive', () => {
    expect(selectedDayIn('2026-12-06', '2026-11-08', '2026-12-07')).toBe('2026-12-06');
    expect(selectedDayIn('2026-11-08', '2026-11-08', '2026-12-07')).toBe('2026-11-08');
    expect(selectedDayIn('2026-12-07', '2026-11-08', '2026-12-07')).toBe('2026-12-07');
  });
  it('drops days outside the range or malformed input', () => {
    expect(selectedDayIn('2026-11-07', '2026-11-08', '2026-12-07')).toBeNull();
    expect(selectedDayIn('2026-13-45', '2026-11-08', '2026-12-07')).toBeNull();
    expect(selectedDayIn('yesterday', '2026-11-08', '2026-12-07')).toBeNull();
    expect(selectedDayIn(null, '2026-11-08', '2026-12-07')).toBeNull();
  });
});

describe('dayLabel', () => {
  it('formats a UTC billing day without shifting it by the local time zone', () => {
    expect(dayLabel('2026-12-06')).toBe('Sun, Dec 6');
  });
});

describe('reconcile (the "matches billing" badge)', () => {
  const s = { billed_usd: 100, lines_usd: 100, idle_usd: 0, unpriced_dbus: 0, billed_through: null, raw_dbus: 50, lines_dbus: 50 };
  it('matches when dollars and usage both agree', () => expect(reconcile(s)).toEqual({ reconciled: true, mismatch: null }));
  it('flags a dollar difference', () => expect(reconcile({ ...s, lines_usd: 99.9 }).mismatch).toMatch(/\$99\.90/));
  it('flags usage dropped or duplicated by a price lookup even when dollars agree', () =>
    expect(reconcile({ ...s, lines_dbus: 60 }).mismatch).toMatch(/60\.0000 DBU/));
});
