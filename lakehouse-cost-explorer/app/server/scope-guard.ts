import type { Application, NextFunction, Request, Response } from 'express';

// AppKit's analytics route takes `parameters` straight from the request body, so the browser could otherwise
// widen the scope (all workspaces, multi-year ranges, other tag keys) and the app's identity would run it.
// This guard enforces the deployed configuration on every analytics query.

export type ScopeConfig = {
  workspaceIds: string[];
  maxLookbackDays: number;
  discountPct: number;
  storageUsdPerGbMonth: number;
  queryParams: { workspace_ids: string; levels_json: string; split_chain_json: string };
};

const DAY = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const valueOf = (params: Record<string, unknown>, name: string): string | undefined => {
  const p = params[name];
  if (p === undefined || p === null) return undefined;
  if (typeof p === 'object' && 'value' in p) return String((p as { value: unknown }).value);
  return String(p);
};

/** Returns a rejection reason, or null when the request stays inside the configured scope. */
export function checkQueryScope(parameters: unknown, cfg: ScopeConfig): string | null {
  if (parameters === undefined || parameters === null) return null;
  if (typeof parameters !== 'object') return 'parameters must be an object';
  const p = parameters as Record<string, unknown>;

  const ws = valueOf(p, 'workspace_ids');
  if (ws !== undefined && !cfg.workspaceIds.includes('*')) {
    const asked = ws.split(',').map((s) => s.trim());
    if (asked.some((id) => !cfg.workspaceIds.includes(id))) return `workspace_ids outside the configured workspaces (${cfg.queryParams.workspace_ids})`;
  }

  const from = valueOf(p, 'date_from');
  const to = valueOf(p, 'date_to');
  if (from !== undefined || to !== undefined) {
    if (!from || !to || !ISO.test(from) || !ISO.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to)) || from > to) return 'invalid date range';
    const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
    if (days > cfg.maxLookbackDays) return `date range of ${days} days exceeds the ${cfg.maxLookbackDays}-day max lookback`;
  }

  const levels = valueOf(p, 'levels_json');
  if (levels !== undefined && levels !== cfg.queryParams.levels_json) return 'levels_json differs from the configured hierarchy levels';
  const chain = valueOf(p, 'split_chain_json');
  if (chain !== undefined && chain !== cfg.queryParams.split_chain_json) return 'split_chain_json differs from the configured split chain';

  const basis = valueOf(p, 'basis');
  if (basis !== undefined && basis !== 'list' && basis !== 'net') return 'basis must be list or net';
  const discount = valueOf(p, 'discount_pct');
  if (discount !== undefined && Number(discount) !== 0 && Number(discount) !== cfg.discountPct) return 'discount_pct must be 0 (list) or the configured discount';
  const storage = valueOf(p, 'storage_usd_per_gb_month');
  if (storage !== undefined && Number(storage) !== cfg.storageUsdPerGbMonth) return 'storage_usd_per_gb_month differs from the configured storage price';
  return null;
}

type Layer = { name?: string; regexp?: RegExp; handle?: unknown };

/**
 * Registers the guard and moves it in front of the analytics router. AppKit mounts plugin routers before
 * running `server.extend()` callbacks, so a plain app.use() would run too late. Returns true when the guard
 * sits before the analytics router (the caller treats false as a startup error).
 */
export function installScopeGuard(app: Application, cfg: ScopeConfig): boolean {
  const guard = (req: Request, res: Response, next: NextFunction) => {
    // Express routes case-insensitively ("/Query/x" reaches the same handler), so match the same way.
    // AppKit also mounts POST /metric/:key on this router. This app registers no metric views, so refuse the route rather
    // than leave a path that bypasses the scope check if one is ever added.
    if (req.method === 'POST' && /^\/metric\//i.test(req.path)) {
      res.status(404).json({ error: 'Metric views are not enabled in this app' });
      return;
    }
    if (req.method !== 'POST' || !/^\/query\//i.test(req.path)) return next();
    const reason = checkQueryScope((req.body as { parameters?: unknown } | undefined)?.parameters, cfg);
    if (reason) {
      res.status(400).json({ error: `Request outside the app's configured scope: ${reason}` });
      return;
    }
    next();
  };
  app.use('/api/analytics', guard);
  const router = Reflect.get(app, '_router') as { stack: Layer[] } | undefined; // Express 4 internals
  const stack = router?.stack;
  if (!stack) return false;
  const guardLayer = stack.pop()!;
  const analyticsIdx = stack.findIndex((l) => l.name === 'router' && l.regexp?.test('/api/analytics/query/x'));
  if (analyticsIdx < 0) {
    stack.push(guardLayer);
    return false;
  }
  stack.splice(analyticsIdx, 0, guardLayer);
  return true;
}
