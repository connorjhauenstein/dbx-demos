const DAY = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Default/clamped UTC date range. Shared by the browser and the server cache warmer so both produce identical params. */
export function clampRange(fromIn: string | null, toIn: string | null, defDays: number, maxDays: number, today = new Date()) {
  const valid = (s: string | null): s is string => !!s && ISO.test(s) && !Number.isNaN(Date.parse(s));
  const todayStr = isoDay(today);
  const to = valid(toIn) && toIn <= todayStr ? toIn : todayStr;
  let from = valid(fromIn) && fromIn <= to ? fromIn : isoDay(new Date(Date.parse(to) - (defDays - 1) * DAY));
  let days = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  if (days > maxDays) {
    from = isoDay(new Date(Date.parse(to) - (maxDays - 1) * DAY));
    days = maxDays;
  }
  return { from, to, days };
}

/** The equal-length window that ends the day before `from` (for "vs prior period"). Shared by the browser and the warmer. */
export function priorRange(from: string, to: string): { from: string; to: string } {
  const f = Date.parse(from);
  const days = Math.round((Date.parse(to) - f) / DAY) + 1;
  const day = (ms: number) => isoDay(new Date(ms));
  return { from: day(f - days * DAY), to: day(f - DAY) };
}
