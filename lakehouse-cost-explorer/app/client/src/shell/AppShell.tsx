import { Suspense } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { Database, LayoutDashboard, ListTree, Moon, ShieldCheck, Sun, Table2 } from 'lucide-react';
import { Mark, Skeleton } from '../components/ui/kit';
import { prefetch } from '../pages/loaders';
import { useBrand } from '../theme/tokens';
import { useThemeMode } from '../theme/ThemeMode';
import { Filters } from './Filters';

const PAGES = [
  { path: '/', label: 'Overview', icon: LayoutDashboard, title: 'Cost overview', lede: 'Where your Databricks spend went, reconciled to billing' },
  { path: '/explore', label: 'Explore', icon: ListTree, title: 'Explore cost', lede: 'Start broad, then open a row to see what is inside it' },
  { path: '/queries', label: 'Queries', icon: Database, title: 'Most expensive queries', lede: 'Estimated cost per query across your warehouses' },
  { path: '/tables', label: 'Tables', icon: Table2, title: 'Cost per table', lede: 'The jobs, pipelines and queries that write each table, plus optimization and monitoring' },
] as const;
const SETUP = { path: '/setup', title: 'Setup check', lede: 'Can the app read each system table it needs?' };

const pageFor = (pathname: string) =>
  PAGES.find((p) => (p.path === '/' ? pathname === '/' : pathname.startsWith(p.path))) ?? (pathname.startsWith(SETUP.path) ? SETUP : null);

export function AppShell() {
  const brand = useBrand();
  const { isDark, toggle } = useThemeMode();
  const loc = useLocation();
  const page = pageFor(loc.pathname);
  // Keep the global filters (range, workspace) when switching pages; the focused node, day and Queries filters belong to one page.
  const carry = () => {
    const sp = new URLSearchParams(loc.search);
    for (const k of ['n', 'wh', 'by', 'split', 'q', 'day', 'stack', 'g']) sp.delete(k);
    const s = sp.toString();
    return s ? `?${s}` : '';
  };
  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <div className="brandmark">
          {brand.logoUrl ? <img src={brand.logoUrl} alt="" /> : brand.mark && <Mark />}
          {brand.title}{brand.org && <small>{brand.org}</small>}
        </div>
        {PAGES.map((p) => (
          <NavLink key={p.path} to={`${p.path}${carry()}`} end={p.path === '/'} onMouseEnter={() => prefetch(p.path)} onFocus={() => prefetch(p.path)}><p.icon size={16} aria-hidden /> {p.label}</NavLink>
        ))}
        <div className="foot">
          <NavLink to={`${SETUP.path}${carry()}`} onMouseEnter={() => prefetch(SETUP.path)} onFocus={() => prefetch(SETUP.path)}><ShieldCheck size={16} aria-hidden /> Setup check</NavLink>
          <button type="button" className="nav-btn" onClick={toggle}>
            {isDark ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />} {isDark ? 'Light mode' : 'Dark mode'}
          </button>
        </div>
      </nav>
      <main className="main">
        {page && (
          <div className="page-head">
            <div>
              <h1>{page.title}</h1>
              <p className="lede">{page.lede}</p>
            </div>
            {page !== SETUP && <Filters />}
          </div>
        )}
        <Suspense fallback={<section className="panel"><Skeleton lines={6} /></section>}><Outlet /></Suspense>
      </main>
    </div>
  );
}
