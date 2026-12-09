import { lazy } from 'react';

// Pages other than the Overview load on first visit (their code is a separate download); hovering a nav link prefetches it.
export const loaders = {
  '/explore': () => import('./ExplorePage').then((m) => ({ default: m.ExplorePage })),
  '/queries': () => import('./QueriesPage').then((m) => ({ default: m.QueriesPage })),
  '/tables': () => import('./TablesPage').then((m) => ({ default: m.TablesPage })),
  '/setup': () => import('./SetupPage').then((m) => ({ default: m.SetupPage })),
} as const;

export const prefetch = (path: string) => { void (loaders as Record<string, (() => Promise<unknown>) | undefined>)[path]?.(); };

export const ExplorePage = lazy(loaders['/explore']);
export const QueriesPage = lazy(loaders['/queries']);
export const TablesPage = lazy(loaders['/tables']);
export const SetupPage = lazy(loaders['/setup']);
