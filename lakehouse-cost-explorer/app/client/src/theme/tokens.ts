import { useEffect } from 'react';
import { useAppConfig } from '../data/config';
import { getBrand } from './brands';
import { useThemeMode } from './ThemeMode';

/** Chart colors as CSS variables (palette.css), so light/dark and brand overrides apply without re-rendering. */
export const DATA_COLOR = 'var(--data)';
export const CHART_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'] as const;
export const OTHER_COLOR = 'var(--chart-other)';
export const MUTED_INK = 'var(--ink-4)';
export const LINE = 'var(--line)';

/** The configured brand (CE_THEME), with its palette overrides applied to the page for the current mode. */
export function useBrand() {
  const cfg = useAppConfig();
  const { isDark } = useThemeMode();
  const brand = getBrand(cfg.theme);
  useEffect(() => {
    const style = document.documentElement.style;
    const set = { ...(brand.light ?? {}), ...(isDark ? brand.dark ?? {} : {}) };
    for (const [k, v] of Object.entries(set)) style.setProperty(k, v);
    return () => { for (const k of Object.keys(set)) style.removeProperty(k); };
  }, [brand, isDark]);
  return { title: brand.title ?? cfg.appTitle, org: brand.org, logoUrl: brand.logoUrl, mark: brand.mark ?? false };
}
