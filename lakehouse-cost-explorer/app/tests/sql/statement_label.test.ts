import { expect, it } from 'vitest';
import { expandSql } from '../../tools/expand-sql';
import { runSql } from '../../tools/run-sql';
import { load } from './helpers';
import { whQueriesCte } from './fixtures';

it('labels queries by text, falling back to id/user/time when text is redacted or empty', () => {
  const rows = runSql(expandSql(`WITH
${whQueriesCte([
  { wh: 'w1', id: '01ef0000-aaaa-bbbb', start: '2026-11-01 10:05:00', end: '2026-11-01 10:06:00', taskMs: 1, text: 'select 1' },
  { wh: 'w1', id: '01ef1111-cccc-dddd', start: '2026-11-01 10:05:00', end: '2026-11-01 10:06:00', taskMs: 1, text: '<REDACTED>', user: 'a@b.com' },
  { wh: 'w1', id: '01ef2222-eeee-ffff', start: '2026-11-01 10:05:00', end: '2026-11-01 10:06:00', taskMs: 1, text: '   ', user: 'a@b.com' },
])}
SELECT statement_id, {{statement_label q}} AS label FROM wh_queries q ORDER BY statement_id`, load));
  expect(rows.map((r) => r.label)).toEqual([
    'select 1',
    'Query 01ef1111 · a@b.com · 2026-11-01 10:05:00',
    'Query 01ef2222 · a@b.com · 2026-11-01 10:05:00',
  ]);
});
