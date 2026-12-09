// shadcn/ui chart primitives (https://ui.shadcn.com/docs/components/chart), trimmed to what this app uses.
// Colors come from a ChartConfig (palette variables), exposed to Recharts as --color-<key> CSS variables; styled by index.css.
import { createContext, useContext, useId, type ComponentProps, type CSSProperties, type ReactNode } from 'react';
import { ResponsiveContainer, Tooltip } from 'recharts';

export type ChartConfig = Record<string, { label?: ReactNode; color?: string }>;

const ChartContext = createContext<{ config: ChartConfig } | null>(null);

function useChart() {
  const ctx = useContext(ChartContext);
  if (!ctx) throw new Error('useChart must be used within a <ChartContainer />');
  return ctx;
}

export function ChartContainer({ config, className, style, children, ...props }: ComponentProps<'div'> & {
  config: ChartConfig;
  children: ComponentProps<typeof ResponsiveContainer>['children'];
}) {
  const id = `chart-${useId().replace(/:/g, '')}`;
  const vars = Object.fromEntries(Object.entries(config).filter(([, v]) => v.color).map(([k, v]) => [`--color-${k}`, v.color]));
  return (
    <ChartContext.Provider value={{ config }}>
      <div data-chart={id} style={{ display: 'flex', justifyContent: 'center', ...vars, ...style } as CSSProperties} className={className} {...props}>
        <ResponsiveContainer>{children}</ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
}

export const ChartTooltip = Tooltip;

type TooltipItem = { name?: string | number; dataKey?: string | number; value?: number | string; color?: string; payload?: Record<string, unknown> };

/** The shadcn tooltip card. With several series it lists them largest first and skips zeros. `footer` adds rows under the values (e.g. a total). */
export function ChartTooltipContent({ active, payload, label, labelFormatter, formatter, footer }: {
  active?: boolean; payload?: TooltipItem[]; label?: string | number;
  labelFormatter?: (label: string) => ReactNode;
  formatter?: (value: number, item: TooltipItem) => ReactNode;
  footer?: (items: TooltipItem[]) => ReactNode;
}) {
  const { config } = useChart();
  if (!active || !payload?.length) return null;
  const items = payload.length > 1 ? payload.filter((p) => Number(p.value) > 0).sort((a, b) => Number(b.value) - Number(a.value)) : payload;
  return (
    <div className="chart-tip">
      <div className="t">{labelFormatter ? labelFormatter(String(label)) : label}</div>
      {items.map((item) => {
        const key = String(item.dataKey ?? item.name ?? 'value');
        return (
          <div key={key} className="item">
            {String(item.color).startsWith('url(')
              ? <span className="swatch hatch" />
              : <span className="swatch" style={{ background: item.color ?? `var(--color-${key})` }} />}
            <span>{config[key]?.label ?? item.name}</span>
            <span className="num">{formatter ? formatter(Number(item.value), item) : item.value}</span>
          </div>
        );
      })}
      {footer?.(payload)}
    </div>
  );
}
