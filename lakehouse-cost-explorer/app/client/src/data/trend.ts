export type TrendRow = { day: string; series: string; usd: number };

export function pivotTrend(rows: TrendRow[]) {
  const totals = new Map<string, number>();
  const days = new Map<string, Record<string, string | number>>();
  for (const r of rows) {
    totals.set(r.series, (totals.get(r.series) ?? 0) + r.usd);
    const d = days.get(r.day) ?? { day: r.day };
    d[r.series] = Number(d[r.series] ?? 0) + r.usd;
    days.set(r.day, d);
  }
  const series = [...totals.keys()].filter((s) => s !== 'Other').sort((a, b) => totals.get(b)! - totals.get(a)!);
  if (totals.has('Other')) series.push('Other');
  const data = [...days.values()].sort((a, b) => String(a.day).localeCompare(String(b.day)))
    .map((d) => Object.fromEntries([['day', d.day], ...series.map((s) => [s, Number(d[s] ?? 0)])]) as Record<string, string | number>);
  return { data, series };
}
