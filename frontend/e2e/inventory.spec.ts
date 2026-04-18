import { test, expect } from '@playwright/test';
import { loginAs, TEST_USERS } from './fixtures/auth';

test.describe('Inventory management', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, TEST_USERS.ops.email, TEST_USERS.ops.password);

    // Navigate to Inventory via sidebar
    await page.getByRole('button', { name: /^inventory$/i }).click();
    // Wait for either a table or the tab nav to appear
    await page.waitForSelector('table, [role="tablist"]', { timeout: 20_000 });
  });

  test('Inventory page loads with stock table', async ({ page }) => {
    // The default tab is "Stock" — should show a table
    await expect(page.locator('table')).toBeVisible({ timeout: 10_000 });
  });

  test('Tab navigation renders all expected tabs', async ({ page }) => {
    // Tabs: Stock, Ledger, Reorder Rules, Transfers, Adjustments History
    await expect(page.getByRole('button', { name: /^stock$/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /ledger/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /reorder/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /transfers/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /adjustments/i })).toBeVisible();
  });

  test('Switching tabs does not crash the page', async ({ page }) => {
    const ledgerTab = page.getByRole('button', { name: /ledger/i });
    await ledgerTab.click();
    // Page should still be functional — no error overlay
    await expect(page.locator('main')).toBeVisible();
  });

  test('"Adjust Inventory" button is visible', async ({ page }) => {
    const adjustBtn = page.getByRole('button', { name: /adjust inventory/i });
    await expect(adjustBtn).toBeVisible();
  });

  test('"Adjust Inventory" button opens adjustment modal', async ({ page }) => {
    await page.getByRole('button', { name: /adjust inventory/i }).click();

    const modal = page
      .locator('[style*="position: fixed"], [style*="position:fixed"]')
      .last();
    await expect(modal).toBeVisible({ timeout: 5_000 });

    // Modal should contain a SKU input
    const skuInput = modal.locator('input[placeholder*="SKU"], input[placeholder*="sku"], input').first();
    await expect(skuInput).toBeVisible();
  });
});
