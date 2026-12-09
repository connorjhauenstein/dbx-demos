import { usd } from '../lib/format';

export { priorRange } from '../../../shared/cost/range';

/**
 * How spend moved against an earlier window. `kind` decides what is fair to show:
 *  pct  - a normal comparison: dollars and percent
 *  tiny - the prior window was a sliver of today's (usually before the workspace existed): dollars only, no alarm color
 *  new  - nothing was spent before
 *  none - no prior window to compare
 */
export type Change = {
  kind: 'pct' | 'tiny' | 'new' | 'none';
  direction: 'up' | 'down' | 'flat' | 'none';
  delta: number; prior: number | null; pct: number | null;
};

/** A prior below this share of current spend (or below $1) makes a percent meaningless. */
const TINY_SHARE = 0.2;
const TINY_USD = 1;

export function changePct(current: number, prior: number | null): Change {
  if (prior === null || !Number.isFinite(prior)) return { kind: 'none', direction: 'none', delta: 0, prior: null, pct: null };
  const delta = current - prior;
  const direction = Math.abs(delta) < 0.005 ? 'flat' : delta > 0 ? 'up' : 'down';
  if (prior < 0.005) return { kind: current < 0.005 ? 'none' : 'new', direction, delta, prior, pct: null };
  if (current > 0 && (prior < TINY_USD || prior < current * TINY_SHARE)) return { kind: 'tiny', direction, delta, prior, pct: null };
  return { kind: 'pct', direction, delta, prior, pct: Math.round((delta / prior) * 1000) / 10 };
}

/** One line for a KPI or tooltip, dollars first: "▲ $200 (+15.4%) vs prior period". */
export function changeText(c: Change, priorLabel = 'prior period'): string {
  const arrow = c.direction === 'up' ? '▲' : c.direction === 'down' ? '▼' : '■';
  const dollars = usd(Math.abs(c.delta));
  switch (c.kind) {
    case 'none': return `no ${priorLabel} to compare`;
    case 'new': return `new spend, nothing in the ${priorLabel}`;
    case 'tiny': return `${arrow} ${dollars} vs ${usd(c.prior)} ${priorLabel}`;
    case 'pct': return c.direction === 'flat'
      ? `■ no change vs ${priorLabel}`
      : `${arrow} ${dollars} (${c.pct! > 0 ? '+' : ''}${c.pct!.toFixed(1)}%) vs ${priorLabel}`;
  }
}

/** Only a fair percent comparison gets the up-is-bad / down-is-good color. */
export const changeTone = (c: Change): 'danger' | 'positive' | 'muted' =>
  c.kind !== 'pct' ? 'muted' : c.direction === 'up' ? 'danger' : c.direction === 'down' ? 'positive' : 'muted';

export type DailyRow = { day: string; series: string; usd: number };

/** Collapses the per-group trend rows into one total per day (the Overview chart is a single series). */
export function dailyTotals(rows: DailyRow[]): { day: string; usd: number }[] {
  const byDay = new Map<string, number>();
  for (const r of rows) byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.usd);
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([day, usd]) => ({ day, usd }));
}

export type ShareRow = { key: string; label: string; usd: number; share: number };

/** Keeps the top `n` rows (input is already ranked), folds the rest into "Other", and computes shares of the total. */
export function topWithOther(rows: { key: string; label: string; usd: number }[], n: number): ShareRow[] {
  const total = rows.reduce((s, r) => s + r.usd, 0);
  const share = (usd: number) => (total > 0 ? usd / total : 0);
  const head = rows.slice(0, n).map((r) => ({ ...r, share: share(r.usd) }));
  const rest = rows.slice(n);
  if (!rest.length) return head;
  const other = rest.reduce((s, r) => s + r.usd, 0);
  return [...head, { key: '__other__', label: 'Other', usd: other, share: share(other) }];
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The Overview's clicked day (`?day=`), honored only when it is a real date inside the current range. */
export function selectedDayIn(raw: string | null, from: string, to: string): string | null {
  if (!raw || !ISO_DAY.test(raw) || Number.isNaN(Date.parse(raw))) return null;
  return raw >= from && raw <= to ? raw : null;
}

const dayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "Sat, Dec 6" for a UTC `YYYY-MM-DD` day (billing days are UTC). */
export const dayLabel = (day: string) => dayFmt.format(new Date(`${day}T00:00:00Z`));
