import { databricks } from './databricks';
import type { Brand } from './types';

// Every other file in this folder is a brand and registers itself: drop in <name>.ts exporting a Brand (see
// example-acme.ts), then set `theme: <name>` in your config. Nothing else to edit.
const files = import.meta.glob<Record<string, Brand>>(['./*.ts', '!./index.ts', '!./types.ts'], { eager: true });

export const BRANDS: Record<string, Brand> = Object.fromEntries(
  Object.values(files).flatMap((m) => Object.values(m)).map((b) => [b.name, b]),
);

export function getBrand(name: string): Brand {
  const b = BRANDS[name];
  if (!b) console.warn(`Unknown CE_THEME "${name}"; using databricks. Add client/src/theme/brands/${name}.ts.`);
  return b ?? databricks;
}
