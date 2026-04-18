import { test, expect } from '@playwright/test';
import { loginAs, TEST_USERS } from './fixtures/auth';

test.describe('Authentication flows', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('login form renders correctly', async ({ page }) => {
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('Remember Me checkbox exists', async ({ page }) => {
    await expect(page.locator('input[type="checkbox"]')).toBeVisible();
    const label = page.locator('label').filter({ hasText: /remember me/i });
    await expect(label).toBeVisible();
  });

  test('Forgot Password link opens modal', async ({ page }) => {
    const forgotBtn = page.getByRole('button', { name: /forgot password/i });
    await expect(forgotBtn).toBeVisible();
    await forgotBtn.click();
    // Modal should appear — look for a heading or input inside a modal overlay
    await expect(page.locator('[style*="position: fixed"], [role="dialog"]').first()).toBeVisible({ timeout: 5_000 });
  });

  test('login with invalid credentials shows error', async ({ page }) => {
    await page.fill('input[type="email"]', 'wrong@example.com');
    await page.fill('input[type="password"]', 'wrongpassword');
    await page.click('button[type="submit"]');

    // Error message should appear — the AuthContext sets an error string
    const errorEl = page.locator('[style*="color: #dc2626"], [style*="color: rgb(220, 38, 38)"]').first();
    await expect(errorEl).toBeVisible({ timeout: 10_000 });
  });

  test('login with valid credentials redirects to dashboard', async ({ page }) => {
    await loginAs(page, TEST_USERS.ops.email, TEST_USERS.ops.password);
    // After login the sidebar should be present
    await expect(page.locator('aside')).toBeVisible();
    // And the login form should be gone
    await expect(page.locator('input[type="email"]')).not.toBeVisible();
  });

  test('logout redirects back to login screen', async ({ page }) => {
    await loginAs(page, TEST_USERS.ops.email, TEST_USERS.ops.password);

    // The user footer area in the sidebar acts as the logout trigger
    const userFooter = page.locator('aside').locator('[style*="cursor: pointer"]').last();
    await userFooter.click();

    // Login form should reappear
    await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 10_000 });
  });
});
