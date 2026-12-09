import { describe, expect, it } from 'vitest';
import { expandSql, type Loader } from '../../tools/expand-sql';

const mem = (files: Record<string, string>): Loader => (name) => {
  const f = files[name];
  if (f === undefined) throw new Error(`missing partial ${name}`);
  return f;
};

describe('expandSql', () => {
  it('inlines includes recursively', () => {
    const load = mem({ a: 'a AS (SELECT 1)\n,\n-- @include b', b: 'b AS (SELECT 2)' });
    expect(expandSql('WITH\n-- @include a\nSELECT 1', load)).toBe('WITH\na AS (SELECT 1)\n,\nb AS (SELECT 2)\nSELECT 1\n');
  });

  it('expands macros with their argument', () => {
    const load = mem({ m_twice: '($1 * 2)' });
    expect(expandSql('SELECT {{twice t.x}} AS y', load)).toBe('SELECT (t.x * 2) AS y\n');
  });

  it('does not treat $ sequences in macro args as replacement patterns', () => {
    const load = mem({ m_id: '$1' });
    expect(expandSql("SELECT {{id '$&'}}", load)).toBe("SELECT '$&'\n");
  });

  it('hoists and dedupes @param lines from all partials, then the banner', () => {
    const load = mem({ p: '-- @param date_from DATE\np AS (SELECT :date_from)' });
    const out = expandSql('-- @param date_from DATE\nWITH\n-- @include p\nSELECT 1', load, '-- GENERATED');
    expect(out.startsWith('-- @param date_from DATE\n-- GENERATED\n')).toBe(true);
    expect(out.match(/@param date_from/g)).toHaveLength(1);
  });

  it('keeps a typegen sample value on a hoisted param', () => {
    const load = mem({ p: '-- @param levels_json STRING = []\np AS (SELECT :levels_json)' });
    expect(expandSql('WITH\n-- @include p\nSELECT 1', load).split('\n')[0]).toBe('-- @param levels_json STRING = []');
  });

  it('rejects a param declared with two types', () => {
    const load = mem({ p: '-- @param x DATE\np AS (SELECT 1)' });
    expect(() => expandSql('-- @param x STRING\nWITH\n-- @include p\nSELECT 1', load)).toThrow(/param x/);
  });

  it('rejects include cycles', () => {
    const load = mem({ a: '-- @include b', b: '-- @include a' });
    expect(() => expandSql('-- @include a', load)).toThrow(/cycle/);
  });
});

describe('expandSql macro with two arguments', () => {
  it('splits `{{name a, b}}` at the first comma into $1 and $2 when the macro uses $2', () => {
    const load = mem({ m_pair: '($1 + $2)' });
    expect(expandSql('SELECT {{pair t.x, size(from_json(:p, \'array<string>\'))}}', load)).toBe("SELECT (t.x + size(from_json(:p, 'array<string>')))\n");
  });
  it('keeps commas inside the single argument when the macro only uses $1', () => {
    const load = mem({ m_one: 'f($1)' });
    expect(expandSql('SELECT {{one a, b}}', load)).toBe('SELECT f(a, b)\n');
  });
});
