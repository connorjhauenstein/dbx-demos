import { expect, it } from 'vitest';
import { toCsv } from './csv';

it('escapes quotes, commas and newlines, and neutralises formula injection but not negative numbers', () => {
  const csv = toCsv([{ key: 'name', header: 'Name' }, { key: 'usd', header: 'Cost' }], [
    { name: 'R&D, "EMEA"', usd: 12.5 }, { name: '=HYPERLINK("x")', usd: -0.5 }, { name: 'a\nb', usd: null },
  ]);
  expect(csv).toBe('Name,Cost\r\n"R&D, ""EMEA""",12.5\r\n"\'=HYPERLINK(""x"")",-0.5\r\n"a\nb",\r\n');
});
