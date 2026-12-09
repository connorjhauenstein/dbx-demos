import { expect, test } from '@playwright/test';

const noBusy = (page: import('@playwright/test').Page) => expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 120_000 });

test('overview shows the KPIs, reconciles to billing and lists the top cost drivers', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/^Total spend/)).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText('Shared-warehouse idle time')).toBeVisible();
  await expect(page.getByText('Biggest product')).toBeVisible();
  await expect(page.getByText('✓ Matches billing')).toBeVisible({ timeout: 120_000 });
  for (const title of ['Daily spend', 'By product', 'Top warehouses', 'Top jobs', 'Most expensive queries']) {
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
  }
});

test('queries lists cost per query and opens the detail drawer', async ({ page }) => {
  await page.goto('/queries');
  await expect(page.getByText('Most expensive queries')).toBeVisible();
  const first = page.locator('[role=row]').nth(1).getByRole('button').first();
  await expect(first).toBeVisible({ timeout: 120_000 });
  await first.click();
  await expect(page.getByText('Estimated cost', { exact: true })).toBeVisible();
  await expect(page.getByText(/each warehouse-hour/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open in Explore' })).toBeVisible();
});

test('explore drills three levels and opens details, and old URLs redirect', async ({ page }) => {
  await page.goto('/explore?g=product');
  const expand = page.getByRole('button', { name: /^Expand / });
  await expect(expand.first()).toBeVisible({ timeout: 120_000 });
  const t0 = Date.now();
  await expand.first().click();
  await noBusy(page);
  await expand.nth(1).click();                 // second level
  await noBusy(page);
  const cold = Date.now() - t0;
  const leaf = page.getByRole('button', { name: /^Details for / }).first();
  await expect(leaf).toBeVisible();
  await leaf.click();                          // third level opens details
  await expect(page.getByText('Estimated cost', { exact: true })).toBeVisible();
  console.log(`explore expand cold=${cold}ms`);
  // Local dev reads the system tables directly and is slow; fail only on a clear regression.
  test.info().annotations.push({ type: 'cold-expand-ms', description: String(cold) });
  expect(cold, 'regression bound: two cold expands < 180 s').toBeLessThan(180_000);
  // Against a staged (deployed-style) app (CE_SMOKE_MATERIALIZED=1) the target is ~2 s per expand.
  if (process.env.CE_SMOKE_MATERIALIZED) expect(cold, 'materialized: two cold expands < 15 s').toBeLessThan(15_000);

  await page.goto('/tag?from=2026-10-01');
  await expect(page).toHaveURL(/\/explore\?from=2026-10-01/);
});

test('setup check reports every system table readable', async ({ page }) => {
  await page.goto('/setup');
  await expect(page.getByText('✓ readable')).toHaveCount(9, { timeout: 180_000 });
});

test('unknown routes render the 404', async ({ page }) => {
  await page.goto('/does-not-exist');
  await expect(page.getByText('Page not found')).toBeVisible({ timeout: 60_000 });
});
