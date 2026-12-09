import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildAll, OUT_DIR, staleGenerated } from '../../tools/build-queries';

it('config/queries matches config/queries-src (run npm run queries:build)', () => {
  const built = buildAll();
  for (const [f, sql] of built) {
    const p = join(OUT_DIR, f);
    expect(existsSync(p), `missing config/queries/${f}`).toBe(true);
    expect(readFileSync(p, 'utf8'), `out of date: ${f}`).toBe(sql);
  }
  expect(staleGenerated(built)).toEqual([]);
});
