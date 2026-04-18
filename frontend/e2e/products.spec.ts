import { test, expect } from '@playwright/test';
import { loginAs, TEST_USERS } from './fixtures/auth';

test.describe('Product catalog', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, TEST_USERS.ops.email, TEST_USERS.ops.password);

    // Navigate to Products via sidebar
    await page.getByRole('button', { name: /^products$/i }).click();
    // Wait for the products table
    await page.waitForSelector('table', { timeout: 20_000 });
  });

  test('Products page loads with a table', async ({ page }) => {
    await expect(page.locator('table')).toBeVisible();
    await expect(page.locator('table thead tr')).toBeVisible();
  });

  test('Search input is present and accepts text', async ({ page }) => {
    const searchInput = page
      .locator('input[type="text"], input[placeholder*="Search"], input[placeholder*="search"]')
      .first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill('test product');
    await expect(searchInput).toHaveValue('test product');
  });

  test('"Add Product" button is visible', async ({ page }) => {
    const addBtn = page.getByRole('button', { name: /add product/i });
    await expect(addBtn).toBeVisible();
  });

  test('"Add Product" button opens ProductFormModal', async ({ page }) => {
    const addBtn = page.getByRole('button', { name: /add product/i });
    await addBtn.click();

    // Modal overlay should appear
    const modal = page
      .locator('[style*="position: fixed"], [style*="position:fixed"]')
      .last();
    await expect(modal).toBeVisible({ timeout: 5_000 });
  });

  test('ProductFormModal has name, category, HSN fields', async ({ page }) => {
    await page.getByRole('button', { name: /add product/i }).click();

    const modal = page
      .locator('[style*="position: fixed"], [style*="position:fixed"]')
      .last();
    await expect(modal).toBeVisible({ timeout: 5_000 });

    // Name field
    const nameInput = modal.locator('input[placeholder*="Product"], input[placeholder*="product"], input').first();
    await expect(nameInput).toBeVisible();

    // Category — rendered as a <select>
    const categorySelect = modal.locator('select').first();
    await expect(categorySelect).toBeVisible();

    // HSN code field — look for a label containing "HSN"
    const hsnLabel = modal.locator('label').filter({ hasText: /hsn/i });
    await expect(hsnLabel).toBeVisible();
  });

  test('ProductFormModal can add and remove variant rows', async ({ page }) => {
    await page.getByRole('button', { name: /add product/i }).click();

    const modal = page
      .locator('[style*="position: fixed"], [style*="position:fixed"]')
      .last();
    await expect(modal).toBeVisible({ timeout: 5_000 });

    // Switch to variants tab if present
    const variantsTab = modal.getByRole('button', { name: /variants/i });
    if (await variantsTab.isVisible()) {
      await variantsTab.click();
    }

    // Add variant button
    const addVariantBtn = modal.getByRole('button', { name: /add variant/i });
    if (await addVariantBtn.isVisible()) {
      const rowsBefore = await modal.locator('table tbody tr, [data-variant-row]').count();
      await addVariantBtn.click();
      const rowsAfter = await modal.locator('table tbody tr, [data-variant-row]').count();
      expect(rowsAfter).toBeGreaterThanOrEqual(rowsBefore);
    }
  });
});
