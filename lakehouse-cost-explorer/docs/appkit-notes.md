# AppKit facts verified for this app (AppKit 0.84.0)

Source: `npx @databricks/appkit docs <path>` against the installed packages in `app/`.
Later tasks cite these sections by number.

## 1. `-- @param` syntax and types

Source: `./docs/plugins/analytics.md`.

```sql
-- @param startDate DATE
-- @param limit INT
-- @param target_catalog STRING = main     -- optional sample value, used only by type generation
```

Supported types (case-insensitive):
- `STRING`, `BOOLEAN`, `DATE`, `TIMESTAMP`, `BINARY`
- `INT`, `BIGINT`, `TINYINT`, `SMALLINT`, bound with `sql.int()` / `sql.bigint()`
- `FLOAT`, `DOUBLE`, bound with `sql.float()` / `sql.double()`
- `NUMERIC`, `DECIMAL`, bound with `sql.numeric()` (strings)

This app uses `DOUBLE` + `sql.double()` for numeric knobs.

Type generation runs `DESCRIBE QUERY` with placeholder defaults (`''` for strings), so JSON params carry sample values (`= []`).

Results arrive as JSON_ARRAY: **scalar cells are strings** (`string | null`), so numbers must be coerced (`z.coerce.number()`).

## 2. Cache

Source: `./docs/plugins/caching.md`. Global config on `createApp`:

```ts
await createApp({ plugins: [...], cache: { enabled: true, ttl: 900 } });
```

Storage is Lakebase-backed when Lakebase env vars exist, otherwise in-memory.
`<key>.sql` runs as the service principal with a shared cache; `<key>.obo.sql` runs as the user with a per-user cache.

## 3. Query tags on analytics queries

Unsupported in 0.84.0 (no option in the analytics, caching, or server docs). The app's own cost stays visible because its warehouse carries `cost_service=cost-explorer` warehouse tags.

## 4. Server shape

Source: `./docs/plugins/server.md`.

```ts
import { createApp, server, analytics } from '@databricks/appkit';
await createApp({
  plugins: [server(), analytics()],
  cache: { enabled: true, ttl: 900 },
  async onPluginsReady(appkit) {
    appkit.server.extend((app) => { app.get('/api/config', (_req, res) => res.json(cfg)); });
  },
});
```

Plugin routes mount under `/api/<pluginName>/...`; the default port is 8000.

## 5. Type generation

- Script `typegen` = `appkit generate-types`. It's non-blocking: types refresh in the background once the warehouse is up.
- `prebuild` = `npm run sync && appkit generate-types --wait`. If the warehouse is unreachable at build time, the build keeps the committed types; if a type file is missing, it fails. **Commit the generated types.**
- Output: `shared/appkit-types/analytics.d.ts` (not `client/src/appKitTypes.d.ts`), plus `metric-views.d.ts`. Watched folder: `config/queries`.
- For a fully resolved run, use `npx @databricks/appkit generate-types --wait`.

## Scaffold specifics

- Package manager: npm (`databricks apps init --package-manager npm`).
- Versions: React 19.2, `react-router` 7 (import from `react-router`), zod 4, vitest 4, Tailwind 4 (used by appkit-ui).
- `app.yaml`: `command: ['npm','run','start']`, `env: DATABRICKS_WAREHOUSE_ID valueFrom sql-warehouse`.
- `databricks.yml`: app resource key `app`, variable `sql_warehouse_id`, target `default`.
