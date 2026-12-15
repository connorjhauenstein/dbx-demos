import { describe, expect, it } from 'vitest';
import { parseQueriesFilters, queriesFiltersToParams, queriesFiltersToSearch } from './queries-filters';

describe('Queries filters', () => {
  it('defaults to no filters', () => {
    expect(parseQueriesFilters(new URLSearchParams(''))).toEqual({ warehouse: '', user: '', split: '', q: '', status: '' });
  });
  it('maps filters to query params, empty meaning all', () => {
    expect(queriesFiltersToParams({ warehouse: 'w1', user: '', split: 'cost_service: orders', q: 'fct', status: 'FAILED' }))
      .toEqual({ warehouse_id: 'w1', executed_by: '', split_key: 'cost_service: orders', search: 'fct', status: 'FAILED' });
  });
  it('round-trips awkward search text through the URL', () => {
    const f = { warehouse: '', user: 'a@b.com', split: '', q: `50% off _ 'x' "y"`, status: 'CANCELED' };
    const sp = new URLSearchParams(queriesFiltersToSearch(f));
    expect(parseQueriesFilters(sp)).toEqual(f);
  });
  it('omits empty filters from the URL', () => {
    expect(queriesFiltersToSearch({ warehouse: '', user: '', split: '', q: '', status: '' })).toBe('');
  });
});
