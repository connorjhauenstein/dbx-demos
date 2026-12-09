import { defineConfig } from '@playwright/test';

// Smoke tests run against a running app: local `npm run dev` by default, or a deployed URL via CE_SMOKE_URL.
export default defineConfig({
  testDir: 'tests',
  testMatch: 'smoke.spec.ts',
  timeout: 240_000,
  use: { baseURL: process.env.CE_SMOKE_URL ?? 'http://localhost:8000', headless: true },
  reporter: [['list']],
});
