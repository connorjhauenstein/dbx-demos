import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { lintClient } from '../../tools/lint-tokens';

it('client code uses tokens only, and data/ never imports Du Bois', () => {
  expect(lintClient(join(dirname(fileURLToPath(import.meta.url)), '..', '..'))).toEqual([]);
});
