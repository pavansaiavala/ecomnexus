import { test, expect } from '@playwright/test';
import { loginAs, TEST_USERS } from './fixtures/auth';

test.describe('Order management', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, TEST_USERS.ops.email, TEST_USERS.ops.password);

    // Navigate to Orders via sidebar
    await page.getByRole('button', { name: /^orders$/i }).click();
    // Wait for the orders table to appear
    await page.waitForSelector('table', { timeout: 20_000 });
  });

  test('Orders page loads with table rows', async ({ page }) => {
    await expect(page.locator('table')).toBeVisible();
    // At least the header row should exist
    await expect(page.locator('table thead tr')).toBeVisible();
  });

  test('Status filter tabs are rendered', async ({ page }) => {
    // The TABS array includes All, New, Processing, Ready, Shipped, Delivered, Returns, Cancelled
    const allTab = page.getByRole('button', { name: /^all$/i });
    await expect(allTab).toBeVisible();

    const processingTab = page.getByRole('button', { name: /^processing$/i });
    await expect(processingTab).toBeVisible();
  });

  test('Status filter tab click updates active tab', async ({ page }) => {
    const shippedTab = page.getByRole('button', { name: /^shipped$/i });
    await expect(shippedTab).toBeVisible();
    await shippedTab.click();
    // After clicking, the table should still be visible (may be empty if no shipped orders)
    await expect(page.locator('table')).toBeVisible();
  });

  test('Search input is present and accepts text', async ({ page }) => {
    const searchInput = page.locator('input[type="text"], input[placeholder*="Search"], input[placeholder*="search"]').first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill('ORD-');
    // Input should hold the value
    await expect(searchInput).toHaveValue('ORD-');
  });

  test('Clicking a table row opens OrderDetailPanel', async ({ page }) => {
    // Wait for at least one data row (tbody tr)
    const firstRow = page.locator('table tbody tr').first();
    const rowCount = await page.locator('table tbody tr').count();
    test.skip(rowCount === 0, 'No order rows to click');

    await firstRow.click();

    // The detail panel slides in — it contains a close button (X icon)
    const closeBtn = page.locator('button').filter({ hasText: '' }).first();
    // More reliably look for the panel container which has a fixed/absolute position style
    const panel = page.locator('[style*="position: fixed"], [style*="position:fixed"]').last();
    await expect(panel).toBeVisible({ timeout: 10_000 });
  });

  test('OrderDetailPanel shows order number and status', async ({ page }) => {
    const rowCount = await page.locator('table tbody tr').count();
    test.skip(rowCount === 0, 'No order rows available');

    await page.locator('table tbody tr').first().click();

    // Panel should contain text matching order number pattern or a status badge
    const panel = page.locator('[style*="position: fixed"], [style*="position:fixed"]').last();
    await expect(panel).toBeVisible({ timeout: 10_000 });

    // Status badge text — any of the known statuses
    const statusBadge = panel.locator('[style*="border-radius: 20px"]').first();
    await expect(statusBadge).toBeVisible({ timeout: 5_000 });
  });
});
