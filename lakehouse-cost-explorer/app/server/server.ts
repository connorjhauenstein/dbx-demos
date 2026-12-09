import { createApp, analytics, server } from '@databricks/appkit';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ConfigError, loadConfig, queryAuthMismatch, stagedQueriesMismatch } from './config';
import { msUntilNextMinute, runPrewarm, shouldPrewarm } from './prewarm';
import { installScopeGuard } from './scope-guard';
import { principalNames } from './principals';
import { createInflight } from './inflight';
import { prewarmTargets } from '../shared/cost/prewarm-targets';

// Fail fast with a readable message before any plugin starts.
const config = loadConfig();
const authMismatch = queryAuthMismatch(readdirSync(join(process.cwd(), 'config', 'queries')), config.authMode);
if (authMismatch) throw new ConfigError(authMismatch);
// Local development (`npm run dev`) reads the system tables directly; a deployed app must read the materialized tables.
if (process.env.NODE_ENV === 'production') {
  const sourceFile = join(process.cwd(), 'config', 'queries', '.source');
  const sourceMismatch = stagedQueriesMismatch(existsSync(sourceFile) ? readFileSync(sourceFile, 'utf8') : null);
  if (sourceMismatch) throw new ConfigError(sourceMismatch);
}

const inflight = createInflight(config);

createApp({
  // Cold queries on a small warehouse can outlast AppKit's 18 s default (defaults.js).
  plugins: [analytics({ timeout: 120_000 }), server()],
  // Billing lags by hours, so an hour-long cache costs no freshness (CE_CACHE_TTL_SECONDS).
  cache: { enabled: true, ttl: config.cacheTtlSeconds },
  async onPluginsReady(appkit) {
    appkit.server.extend((app) => {
      // Enforce the configured scope (workspaces, lookback, levels, discount) on every analytics query.
      if (!installScopeGuard(app, config)) {
        throw new ConfigError('scope guard could not be placed before the analytics route (AppKit/Express internals changed)');
      }
      app.get('/api/config', (_req, res) => {
        res.json(config);
      });
      // The shared "not yet billed" estimate: returned at once; refreshed in the background at most every 30 minutes.
      app.get('/api/inflight', (_req, res) => {
        res.json(inflight.get());
      });
      // ?ids=<application id>,... -> { id: display name } for service principals in "Run by"
      app.get('/api/principals', (req, res) => {
        const ids = typeof req.query.ids === 'string' ? req.query.ids.split(',') : [];
        void principalNames(ids).then((n) => res.json(n));
      });
    });
  },
})
  .then(() => { if (shouldPrewarm(config)) schedulePrewarm(); })
  .catch((err) => {
    // Log, then exit non-zero so the Apps runtime reports a failed start instead of a healthy-looking idle process.
    console.error(err);
    process.exit(1);
  });

/** Warm the default views once at startup, then every CE_PREWARM_INTERVAL_MINUTES (0 = startup only). */
function schedulePrewarm() {
  const baseUrl = `http://localhost:${Number(process.env.DATABRICKS_APP_PORT ?? 8000)}`;
  const warm = async () => {
    const t0 = Date.now();
    const results = await runPrewarm(baseUrl, prewarmTargets(config));
    const failed = results.filter((r) => !r.ok);
    console.log(`[cost-explorer] prewarm ${results.length - failed.length}/${results.length} ok in ${Date.now() - t0} ms`
      + (failed.length ? `; failed: ${failed.map((r) => `${r.key} (${r.detail ?? '?'})`).join(', ')}` : ''));
  };
  setTimeout(() => void warm(), 5_000).unref();
  if (config.prewarmAtMinute !== null) {
    // Clock-aligned: each warm-up runs at the same minute past the hour (just after the refresh job), then re-arms.
    const arm = () => setTimeout(() => { void warm(); arm(); }, msUntilNextMinute(new Date(), config.prewarmAtMinute!)).unref();
    arm();
  } else if (config.prewarmIntervalMinutes > 0) {
    setInterval(() => void warm(), config.prewarmIntervalMinutes * 60_000).unref();
  }
}
