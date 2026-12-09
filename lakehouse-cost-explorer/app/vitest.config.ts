import { defineConfig } from 'vitest/config';
import path from 'node:path';

const shared = {
  globals: true,
  exclude: ['**/node_modules/**', '**/dist/**', '**/.databricks/**'],
};

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './client/src'),
    },
  },
  test: {
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: {
          ...shared,
          name: 'unit',
          include: ['tests/unit/**/*.test.ts', 'client/src/**/*.test.ts', 'server/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          ...shared,
          name: 'sql',
          include: ['tests/sql/**/*.test.ts'],
          testTimeout: 300_000,
          hookTimeout: 300_000,
          fileParallelism: false,
        },
      },
    ],
  },
});
