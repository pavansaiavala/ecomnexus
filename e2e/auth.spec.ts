import { test, expect } from '@playwright/test';

/**
 * Authentication E2E Tests
 * Tests login flow, session management, and RBAC
 */

test.describe('Authentication', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to login page before each test
    await page.goto('/login');
  });

  test('should display login form', async ({ page }) => {
    // Check page title
    await expect(page).toHaveTitle(/Nexus|Login/);
    
    // Check form elements exist
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('should show error on invalid credentials', async ({ page }) => {
    // Fill in invalid credentials
    await page.fill('input[type="email"]', 'invalid@example.com');
    await page.fill('input[type="password"]', 'wrongpassword');
    
    // Submit form
    await page.click('button[type="submit"]');
    
    // Should show error message
    await expect(page.locator('text=/invalid|error|failed/i')).toBeVisible();
    
    // Should stay on login page
    await expect(page).toHaveURL(/.*login.*/);
  });

  test('should login successfully with valid credentials', async ({ page }) => {
    // Fill in valid credentials (test account)
    await page.fill('input[type="email"]', 'test@nexus.dev');
    await page.fill('input[type="password"]', 'Test@1234');
    
    // Submit form
    await page.click('button[type="submit"]');
    
    // Should redirect to dashboard
    await page.waitForURL('/dashboard');
    await expect(page).toHaveURL('/dashboard');
    
    // Should show dashboard content
    await expect(page.locator('text=Dashboard')).toBeVisible();
  });

  test('should redirect to intended page after login', async ({ page }) => {
    // Try to access protected page while logged out
    await page.goto('/orders');
    
    // Should redirect to login with return URL
    await expect(page).toHaveURL(/.*login.*/);
    
    // Login
    await page.fill('input[type="email"]', 'test@nexus.dev');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    
    // Should redirect to originally requested page
    await page.waitForURL('/orders');
    await expect(page).toHaveURL('/orders');
  });

  test('should persist session across page reloads', async ({ page }) => {
    // Login first
    await page.fill('input[type="email"]', 'test@nexus.dev');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    
    await page.waitForURL('/dashboard');
    
    // Reload page
    await page.reload();
    
    // Should still be logged in
    await expect(page.locator('text=Dashboard')).toBeVisible();
    await expect(page.locator('text=/login|sign in/i')).not.toBeVisible();
  });

  test('should logout successfully', async ({ page }) => {
    // Login first
    await page.fill('input[type="email"]', 'test@nexus.dev');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    
    await page.waitForURL('/dashboard');
    
    // Click logout (assuming there's a logout button)
    await page.click('[data-testid="logout-button"], button:has-text("Logout"), button:has-text("Sign out")');
    
    // Should redirect to login
    await expect(page).toHaveURL(/.*login.*/);
    
    // Try to access protected page
    await page.goto('/orders');
    
    // Should be redirected to login again
    await expect(page).toHaveURL(/.*login.*/);
  });
});

test.describe('RBAC - Role Based Access Control', () => {
  test('OPS_MANAGER can access orders and logistics', async ({ page }) => {
    // Login as OPS_MANAGER
    await page.fill('input[type="email"]', 'ops@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    
    await page.waitForURL('/dashboard');
    
    // Should see orders in navigation
    await expect(page.locator('text=Orders')).toBeVisible();
    
    // Should access orders page
    await page.goto('/orders');
    await expect(page).toHaveURL('/orders');
    
    // Should access logistics
    await page.goto('/logistics');
    await expect(page).toHaveURL('/logistics');
  });

  test('FINANCE_ADMIN can access finance and reports', async ({ page }) => {
    // Login as FINANCE_ADMIN
    await page.fill('input[type="email"]', 'finance@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    
    await page.waitForURL('/dashboard');
    
    // Should access finance
    await page.goto('/finance');
    await expect(page).toHaveURL('/finance');
    
    // Should access reports
    await page.goto('/reports');
    await expect(page).toHaveURL('/reports');
  });

  test('CS_EXECUTIVE can access tickets and customers', async ({ page }) => {
    // Login as CS_EXECUTIVE
    await page.fill('input[type="email"]', 'cs@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    
    await page.waitForURL('/dashboard');
    
    // Should access tickets
    await page.goto('/tickets');
    await expect(page).toHaveURL('/tickets');
    
    // Should access customers
    await page.goto('/customers');
    await expect(page).toHaveURL('/customers');
  });

  test('TENANT_ADMIN can access settings and users', async ({ page }) => {
    // Login as TENANT_ADMIN
    await page.fill('input[type="email"]', 'admin@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    
    await page.waitForURL('/dashboard');
    
    // Should access settings
    await page.goto('/settings');
    await expect(page).toHaveURL('/settings');
    
    // Should access users
    await page.goto('/users');
    await expect(page).toHaveURL('/users');
  });

  test('READONLY user cannot modify data', async ({ page }) => {
    // Login as READONLY user
    await page.fill('input[type="email"]', 'readonly@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    
    await page.waitForURL('/dashboard');
    
    // Go to orders
    await page.goto('/orders');
    
    // Should see orders but not edit buttons
    await expect(page.locator('tbody tr')).toBeVisible();
    await expect(page.locator('button:has-text("Edit"), button:has-text("Delete")')).not.toBeVisible();
  });
});

test.describe('Password Reset', () => {
  test('should show password reset form', async ({ page }) => {
    await page.goto('/forgot-password');
    
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('button:has-text("Reset"), button:has-text("Send")')).toBeVisible();
  });

  test('should send password reset email', async ({ page }) => {
    await page.goto('/forgot-password');
    
    await page.fill('input[type="email"]', 'test@nexus.dev');
    await page.click('button:has-text("Reset"), button:has-text("Send")');
    
    // Should show success message
    await expect(page.locator('text=/sent|email|check/i')).toBeVisible();
  });
});
