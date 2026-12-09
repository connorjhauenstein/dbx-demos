import { expect, it } from 'vitest';
import { BRANDS, getBrand } from './brands';

it('registers every brand file in brands/ by its name', () => {
  expect(BRANDS.databricks?.name).toBe('databricks');
  expect(BRANDS.circles?.mark).toBe(true);
  expect(BRANDS['example-acme']?.org).toBe('Acme');
});

it('falls back to the default brand for an unknown theme', () => expect(getBrand('nope').name).toBe('databricks'));
