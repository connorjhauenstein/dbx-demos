const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const moneyCompact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const plain = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

export const usd = (v: number | string | null | undefined, compact = false) =>
  (compact && Math.abs(Number(v ?? 0)) >= 10_000 ? moneyCompact : money).format(Number(v ?? 0));
export const pct = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : '—');
export const dbus = (v: number | string | null | undefined) => plain.format(Number(v ?? 0));
