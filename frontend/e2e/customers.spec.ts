import { test, expect } from '@playwright/test';
import { loginAs, TEST_USERS } from './fixtures/auth';

test.describe('Customer management', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, TEST_USERS.ops.email, TEST_USERS.ops.password);

    // Navigate to Customers via sidebar
    await page.getByRole('button', { name: /^customers$/i }).click();
    // Wait for the customers table
    await page.waitForSelector('table', { timeout: 20_000 });
  });

  test('Customers page loads with a table', async ({ page }) => {
    await expect(page.locator('table')).toBeVisible();
    await expect(page.locator('table thead tr')).toBeVisible();
  });

  test('Search input is present and accepts text', async ({ page }) => {
    const searchInput = page
      .locator('input[type="text"], input[placeholder*="Search"], input[placeholder*="search"]')
      .first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Rahul');
    await expect(searchInput).toHaveValue('Rahul');
  });

  test('Clicking a customer row opens CustomerDetailPanel', async ({ page }) => {
    const rowCount = await page.locator('table tbody tr').count();
    test.skip(rowCount === 0, 'No customer rows to click');

    await page.locator('table tbody tr').first().click();

    // Panel should appear — look for a fixed overlay
    const panel = page
      .locator('[style*="position: fixed"], [style*="position:fixed"]')
      .last();
    await expect(panel).toBeVisible({ timeout: 10_000 });
  });

  test('CustomerDetailPanel has Overview, Orders, Addresses, Loyalty tabs', async ({ page }) => {
    const rowCount = await page.locator('table tbody tr').count();
    test.skip(rowCount === 0, 'No customer rows to click');

    await page.locator('table tbody tr').first().click();

    const panel = page
      .locator('[style*="position: fixed"], [style*="position:fixed"]')
      .last();
    await expect(panel).toBeVisible({ timeout: 10_000 });

    // Check for the four tab labels
    await expect(panel.getByRole('button', { name: /overview/i })).toBeVisible({ timeout: 5_000 });
    await expect(panel.getByRole('button', { name: /orders/i })).toBeVisible({ timeout: 5_000 });
    await expect(panel.getByRole('button', { name: /addresses/i })).toBeVisible({ timeout: 5_000 });
    await expect(panel.getByRole('button', { name: /loyalty/i })).toBeVisible({ timeout: 5_000 });
  });
});
