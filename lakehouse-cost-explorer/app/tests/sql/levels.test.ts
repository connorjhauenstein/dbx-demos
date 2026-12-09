import { describe, expect, it } from 'vitest';
import { expandSql } from '../../tools/expand-sql';
import { runSql } from '../../tools/run-sql';
import { load } from './helpers';
import { mapLit } from './fixtures';

const resolve = (tags: Record<string, string> | null, levels: string[][]) => {
  const sql = expandSql(`SELECT to_json({{levels t.tags}}) AS v FROM (SELECT ${mapLit(tags)} AS tags) t`, load);
  const [row] = runSql(sql, [{ name: 'levels_json', value: JSON.stringify(levels), type: 'STRING' }]);
  return JSON.parse(row.v ?? 'null');
};

describe('{{levels}}', () => {
  it('matches case-insensitively, trims blanks to null, and resolves duplicate-case keys deterministically', () => {
    // Review Focus 1: 'Owner' and 'owner' on the same row; array_sort puts 'Owner' first.
    expect(resolve({ Owner: 'A', owner: 'b', Cost_Function: '  ', Team: 'x' }, [['owner'], ['cost_function'], ['team'], ['missing']]))
      .toEqual(['A', null, 'x', null]);
  });
  it('uses aliases', () => {
    expect(resolve({ CostFunction: 'svc' }, [['cost_function', 'costfunction']])).toEqual(['svc']);
  });
  it('returns an empty array when no levels are configured', () => {
    expect(resolve({ a: '1' }, [])).toEqual([]);
  });
  it('treats a NULL tag map as all-missing', () => {
    expect(resolve(null, [['a']])).toEqual([null]);
  });
});
