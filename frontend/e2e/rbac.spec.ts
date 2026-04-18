import { test, expect } from '@playwright/test';
import { loginAs, TEST_USERS } from './fixtures/auth';

/**
 * RBAC tests — login as a WAREHOUSE_OPERATOR and verify sidebar visibility.
 *
 * According to rbac.ts:
 *   WAREHOUSE_OPERATOR can see:  orders, products, inventory, warehouse, logistics, returns
 *   WAREHOUSE_OPERATOR cannot see: finance, zeron, marketplace, b2b, engagement, tickets, settings, team
 */
test.describe('Role-based access — Warehouse Operator', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, TEST_USERS.warehouse.email, TEST_USERS.warehouse.password);
  });

  test('Warehouse sidebar item IS visible', async ({ page }) => {
    const warehouseBtn = page.locator('aside').getByRole('button', { name: /^warehouse$/i });
    await expect(warehouseBtn).toBeVisible({ timeout: 10_000 });
  });

  test('Orders sidebar item IS visible', async ({ page }) => {
    const ordersBtn = page.locator('aside').getByRole('button', { name: /^orders$/i });
    await expect(ordersBtn).toBeVisible({ timeout: 10_000 });
  });

  test('Finance sidebar item is NOT visible', async ({ page }) => {
    // WAREHOUSE_OPERATOR is not in the finance SIDEBAR_MODULES list
    const financeBtn = page.locator('aside').getByRole('button', { name: /^finance$/i });
    await expect(financeBtn).not.toBeVisible();
  });

  test('Zeron AI sidebar item is NOT visible', async ({ page }) => {
    // WAREHOUSE_OPERATOR is not in the zeron SIDEBAR_MODULES list
    const zeronBtn = page.locator('aside').getByRole('button', { name: /zeron/i });
    await expect(zeronBtn).not.toBeVisible();
  });

  test('Settings sidebar item is NOT visible', async ({ page }) => {
    const settingsBtn = page.locator('aside').getByRole('button', { name: /^settings$/i });
    await expect(settingsBtn).not.toBeVisible();
  });
});
