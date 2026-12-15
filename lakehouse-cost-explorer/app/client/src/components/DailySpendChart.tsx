import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Rectangle, ReferenceLine, XAxis, YAxis, type BarProps } from 'recharts';
import { changePct, changeText, changeTone, dayLabel } from '../data/overview';
import { usd } from '../lib/format';
import { CHART_COLORS, DATA_COLOR, LINE, MUTED_INK, OTHER_COLOR } from '../theme/tokens';
import { Card } from './Card';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from './ui/chart';
import { Callout, Pill, Seg, Skeleton } from './ui/kit';

export type DailyMode = 'total' | 'tag';

export type DailySpendChartProps = {
  data: { day: string; usd: number }[];
  /** The same days split into groups (top 6 plus Other), shown when `mode` is not 'total'. */
  stacked?: { data: Record<string, string | number>[]; series: string[] };
  mode?: DailyMode;
  onModeChange?: (mode: DailyMode) => void;
  /** The first tag level's key, e.g. "cost_function"; omit when no tag levels are configured. */
  tagLabel?: string;
  loading?: boolean;
  error?: string | null;
  /** The clicked day that filters the rest of the page; other bars are dimmed while it is set. */
  selectedDay?: string | null;
  onSelectDay?: (day: string | null) => void;
  /** Not-yet-billed estimate, drawn as a hatched segment on top of that day's bar (never part of the billed totals). */
  estimate?: { day: string; usd: number } | null;
  /** The product the chart is focused on (picked in "By product"), shown as a chip that clears it. */
  product?: string | null;
  onClearProduct?: () => void;
};

const shortDay = (day: string) => dayLabel(day).replace(/^\w+, /, '');

type Row = Record<string, string | number>;
type Series = { key: string; name: string; color: string };

/** Stacked series start with the Total view's blue, so switching between Total and a breakdown keeps the main color. */
const STACK_COLORS = [DATA_COLOR, ...CHART_COLORS.filter((c) => c !== 'var(--chart-3)')];

/** Chart plus legend row: the same in every mode and while loading, so the card never resizes. */
const CHART_HEIGHT = 256;
const BODY_HEIGHT = CHART_HEIGHT + 30;

/** Spend per day (optionally for one product), as a total or stacked by tag group (shades of blue). Clicking a bar selects that day (clicking it again, or the chip, clears it). */
export function DailySpendChart({
  data, stacked, mode = 'total', onModeChange, tagLabel, loading, error, selectedDay = null, onSelectDay, estimate = null, product = null, onClearProduct,
}: DailySpendChartProps) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const groups = mode !== 'total' && stacked?.series.length ? stacked : null;
  const isStacked = groups !== null;

  // Series names can hold spaces and parens, so bars use stable keys (s0, s1, ...) and the config carries the label.
  const series = useMemo<Series[]>(() => (groups
    ? groups.series.map((name, i) => ({ key: `s${i}`, name, color: name === 'Other' ? OTHER_COLOR : STACK_COLORS[i % STACK_COLORS.length] }))
    : [{ key: 'usd', name: 'Spend', color: DATA_COLOR }]), [groups]);
  const rows = useMemo<Row[]>(() => {
    const base: Row[] = groups
      ? groups.data.map((d) => { const r: Row = { day: d.day }; for (const s of series) r[s.key] = d[s.name] ?? 0; return r; })
      : data.map((d) => ({ ...d }));
    if (estimate) {
      // today may have no billed rows yet: add its bar so the estimate has somewhere to sit
      const hit = base.find((r) => r.day === estimate.day);
      if (hit) hit.est = estimate.usd;
      else base.push({ day: estimate.day, ...Object.fromEntries(series.map((s) => [s.key, 0])), est: estimate.usd });
    }
    return base;
  }, [groups, data, series, estimate]);
  // Which segment is on top of each day's bar (the last non-zero visible one), so only it gets rounded corners.
  const topKey = useMemo(() => {
    const keys = [...series.filter((s) => !hidden.has(s.name)).map((s) => s.key), ...(estimate ? ['est'] : [])];
    return new Map(rows.map((r) => [String(r.day), [...keys].reverse().find((k) => Number(r[k] ?? 0) > 0)]));
  }, [rows, series, hidden, estimate]);
  const roundTop = (key: string): BarProps['shape'] => function RoundedTop(p: unknown) {
    const props = p as React.ComponentProps<typeof Rectangle> & { payload?: Row };
    return <Rectangle {...props} radius={topKey.get(String(props.payload?.day)) === key ? [3, 3, 0, 0] : 0} />;
  };
  const config: ChartConfig = Object.fromEntries(series.map((s) => [s.key, { label: s.name, color: s.color }]));
  const visible = series.filter((s) => !hidden.has(s.name));

  const totalByDay = useMemo(() => new Map(data.map((d) => [d.day, d.usd])), [data]);
  const prevByDay = useMemo(() => new Map(data.map((d, i) => [d.day, i > 0 ? data[i - 1].usd : null])), [data]);
  const avg = data.length ? data.reduce((s, d) => s + d.usd, 0) / data.length : 0;

  const toggleDay = (day: string) => onSelectDay?.(day === selectedDay ? null : day);
  const toggleSeries = (name: string) => setHidden((h) => { const n = new Set(h); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  const dim = (day: unknown) => (selectedDay && day !== selectedDay ? 0.28 : 1);

  const modes = [
    { value: 'total' as const, label: 'Total' },
    ...(tagLabel ? [{ value: 'tag' as const, label: `By ${tagLabel}` }] : []),
  ];
  const actions = (
    <>
      {product && <Pill dot={false} onClose={onClearProduct} closeLabel="Show all products">Product: {product}</Pill>}
      {selectedDay && <Pill dot={false} onClose={() => onSelectDay?.(null)} closeLabel="Clear the selected day">{dayLabel(selectedDay)}</Pill>}
      {onModeChange && modes.length > 1 && <Seg label="Group daily spend" value={mode} options={modes} onChange={(m) => { setHidden(new Set()); onModeChange(m); }} />}
    </>
  );

  return (
    <Card title="Daily spend" actions={actions}
      subtitle={[avg > 0 && `avg ${usd(avg)}/day`, onSelectDay && 'click a day to filter the page'].filter(Boolean).join(' · ') || undefined}>
      <div style={{ height: BODY_HEIGHT, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {error ? <Callout title="Could not load the daily trend">{error}</Callout>
          : loading ? <Skeleton lines={7} />
          : (
            <>
              <ChartContainer config={config} style={{ height: CHART_HEIGHT, minWidth: 0 }} role="img"
                aria-label={`Daily spend${product ? ` for ${product}` : ''}${isStacked ? ` by ${tagLabel}` : ''}${selectedDay ? `, ${dayLabel(selectedDay)} selected` : ''}`}>
                <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
                  onClick={(e) => { if (e?.activeLabel) toggleDay(String(e.activeLabel)); }}
                  style={{ cursor: onSelectDay ? 'pointer' : undefined }}>
                  <CartesianGrid stroke={LINE} vertical={false} />
                  <XAxis dataKey="day" tickFormatter={shortDay} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis tickFormatter={(v: number) => usd(v, true)} tickLine={false} axisLine={false} width={64} />
                  <ChartTooltip cursor={{ fill: LINE, opacity: 0.5 }} content={
                    <ChartTooltipContent labelFormatter={dayLabel} formatter={(v) => usd(v)} footer={(items) => {
                      const day = items[0]?.payload?.day;
                      if (typeof day !== 'string') return null;
                      const total = totalByDay.get(day) ?? 0;
                      const change = changePct(total, prevByDay.get(day) ?? null);
                      const tone = { danger: 'up', positive: 'down', muted: 'muted' }[changeTone(change)];
                      return (
                        <>
                          {isStacked && <div className="total"><span>Total</span><span className="num">{usd(total)}</span></div>}
                          {change.kind !== 'none' && <div className={tone}>{changeText(change, 'prior day')}</div>}
                        </>
                      );
                    }} />
                  } />
                  {avg > 0 && !isStacked && <ReferenceLine y={avg} stroke={MUTED_INK} strokeDasharray="4 4" ifOverflow="extendDomain" />}
                  <defs>
                    <pattern id="ce-est-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width="6" height="6" fill={DATA_COLOR} fillOpacity={0.18} />
                      <line x1="0" y1="0" x2="0" y2="6" stroke={DATA_COLOR} strokeWidth="2.5" strokeOpacity={0.55} />
                    </pattern>
                  </defs>
                  {visible.map((s) => (
                    <Bar key={s.key} dataKey={s.key} name={s.name} stackId="cost" fill={`var(--color-${s.key})`} isAnimationActive={false}
                      shape={roundTop(s.key)}>
                      {rows.map((d) => <Cell key={String(d.day)} fillOpacity={dim(d.day)} />)}
                    </Bar>
                  ))}
                  {estimate && (
                    <Bar dataKey="est" name="Estimated, not yet billed" stackId="cost" fill="url(#ce-est-hatch)" isAnimationActive={false} shape={roundTop('est')}>
                      {rows.map((d) => <Cell key={String(d.day)} fillOpacity={dim(d.day)} />)}
                    </Bar>
                  )}
                </BarChart>
              </ChartContainer>
              {isStacked ? (
                <div className="legend" role="group" aria-label="Show or hide groups">
                  {series.map((s) => {
                    const off = hidden.has(s.name);
                    return (
                      <button key={s.key} type="button" className={off ? 'off' : undefined} onClick={() => toggleSeries(s.name)} aria-pressed={!off}>
                        <span className="swatch" style={{ background: s.color }} />{s.name}
                      </button>
                    );
                  })}
                  {estimate && <span><span className="swatch hatch" />Estimated, not yet billed</span>}
                </div>
              ) : (
                <div className="legend">
                  <span><span className="swatch" style={{ background: DATA_COLOR }} />Spend</span>
                  {avg > 0 && <span><span className="dash" />Daily average</span>}
                  {estimate && <span><span className="swatch hatch" />Estimated, not yet billed</span>}
                </div>
              )}
            </>
          )}
      </div>
    </Card>
  );
}
