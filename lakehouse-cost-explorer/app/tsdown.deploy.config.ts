import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsdown';

// Deploy-only server build: one self-contained bundle with every dependency inlined, so the Databricks Apps
// container's `npm install` has nothing to fetch (registry access there hung until the install watchdog).
export default defineConfig({
  entry: ['server/server.ts'],
  outDir: '.deploy-build/dist',
  platform: 'node',
  format: 'esm',
  target: 'node20',
  unbundle: false,
  noExternal: [/.*/],
  alias: { '@ast-grep/napi': fileURLToPath(new URL('./tools/shims/ast-grep-napi.js', import.meta.url)) },
  // Dev-only toolchains AppKit reaches only in development (Vite dev server, lint, evals). Production never
  // loads them; the staging smoke run proves it by starting with no node_modules at all.
  external: [
    ...builtinModules, ...builtinModules.map((m) => `node:${m}`),
    /^vite($|\/)/, /^rolldown/, /^lightningcss/, /^@tailwindcss\//, /^tailwindcss/, /^esbuild/, /^fsevents/,
    /^typescript$/, /^@mlflow\//, /^autoevals/, /^vitest/, /^@vitejs\//,
  ],
  outExtensions: () => ({ js: '.js' }),
  clean: true,
});
