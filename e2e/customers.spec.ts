import { test, expect } from '@playwright/test';

/**
 * Customer Management E2E Tests
 */

test.describe('Customer Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'cs@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    await page.waitForURL('/dashboard');
  });

  test('can view customers list', async ({ page }) => {
    await page.goto('/customers');
    
    await expect(page.locator('h1:has-text("Customers"), h2:has-text("Customers")')).toBeVisible();
    await expect(page.locator('table, [data-testid="customers-list"]')).toBeVisible();
  });

  test('can create new customer', async ({ page }) => {
    await page.goto('/customers');
    
    // Click add customer
    await page.click('button:has-text("Add Customer"), button:has-text("New Customer")');
    
    // Fill customer details
    await page.fill('input[name="name"], input[placeholder*="name"]', 'John Doe');
    await page.fill('input[type="email"]', 'john.doe@example.com');
    await page.fill('input[type="tel"], input[name="phone"]', '9876543210');
    
    // Save
    await page.click('button:has-text("Save"), button[type="submit"]');
    
    // Should show success or redirect
    await expect(page.locator('text=/created|success/i')).toBeVisible();
  });

  test('can view customer details', async ({ page }) => {
    await page.goto('/customers');
    
    // Click on first customer
    await page.click('tbody tr:first-child, [data-testid="customer-row"]:first-child');
    
    // Should show customer details
    await expect(page.locator('text=/orders|activity|details/i')).toBeVisible();
  });

  test('can edit customer', async ({ page }) => {
    await page.goto('/customers');
    
    // Click on customer
    await page.click('tbody tr:first-child');
    
    // Click edit
    await page.click('button:has-text("Edit")');
    
    // Update name
    await page.fill('input[name="name"]', 'Jane Doe Updated');
    
    // Save
    await page.click('button:has-text("Save")');
    
    // Verify update
    await expect(page.locator('text=/updated|success/i')).toBeVisible();
  });

  test('can search customers', async ({ page }) => {
    await page.goto('/customers');
    
    // Search
    await page.fill('input[placeholder*="search"]', 'test');
    await page.press('input[placeholder*="search"]', 'Enter');
    
    // Wait for results
    await page.waitForTimeout(500);
    
    // Should show filtered results
    await expect(page.locator('table tbody tr, [data-testid="customer-row"]')).toBeVisible();
  });

  test('can view customer order history', async ({ page }) => {
    await page.goto('/customers');
    
    // Click on customer
    await page.click('tbody tr:first-child');
    
    // Look for orders section
    await expect(page.locator('text=/orders|purchase history/i')).toBeVisible();
  });
});

test.describe('B2B Customer Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'admin@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    await page.waitForURL('/dashboard');
  });

  test('can create B2B account with credit limit', async ({ page }) => {
    await page.goto('/b2b');
    
    // Click add B2B account
    await page.click('button:has-text("Add Account")');
    
    // Fill company details
    await page.fill('input[name="company_name"]', 'Acme Corp');
    await page.fill('input[name="gstin"]', '29AABCT1332L1ZX');
    
    // Set credit limit
    await page.fill('input[name="credit_limit"]', '100000');
    await page.fill('input[name="payment_terms_days"]', '30');
    
    // Save
    await page.click('button:has-text("Save")');
    
    // Should show success
    await expect(page.locator('text=/created|success/i')).toBeVisible();
  });

  test('can view B2B credit utilization', async ({ page }) => {
    await page.goto('/b2b');
    
    // Click on B2B account
    await page.click('tbody tr:first-child');
    
    // Should show credit summary
    await expect(page.locator('text=/credit limit|outstanding|available/i')).toBeVisible();
  });
});
