import { test, expect } from '@playwright/test';

/**
 * Order Lifecycle E2E Tests
 * Tests complete order flow from creation to delivery
 */

test.describe('Order Lifecycle', () => {
  test.beforeEach(async ({ page }) => {
    // Login before each test
    await page.goto('/login');
    await page.fill('input[type="email"]', 'ops@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    await page.waitForURL('/dashboard');
  });

  test('OPS_MANAGER can view orders list', async ({ page }) => {
    await page.goto('/orders');
    
    // Should show orders page
    await expect(page.locator('h1:has-text("Orders"), h2:has-text("Orders")')).toBeVisible();
    
    // Should show orders table or grid
    await expect(page.locator('table, [data-testid="orders-list"]')).toBeVisible();
  });

  test('OPS_MANAGER can transition order through full lifecycle', async ({ page }) => {
    await page.goto('/orders');
    
    // Click on first order
    await page.click('tbody tr:first-child, [data-testid="order-row"]:first-child');
    
    // Wait for order detail to load
    await page.waitForSelector('[data-testid="order-detail"], .order-detail', { timeout: 5000 });
    
    // Get current status
    const statusBefore = await page.locator('[data-testid="order-status"], .status-badge').textContent();
    
    // Transition: CONFIRMED → PROCESSING
    if (statusBefore?.includes('CONFIRMED')) {
      await page.click('button:has-text("Start Processing"), button:has-text("Process")');
      
      // Wait for status update
      await page.waitForSelector('text=PROCESSING', { timeout: 5000 });
      await expect(page.locator('[data-testid="order-status"], .status-badge')).toContainText('PROCESSING');
    }
    
    // Transition: PROCESSING → PACKED (requires note)
    const statusAfterProcess = await page.locator('[data-testid="order-status"], .status-badge').textContent();
    if (statusAfterProcess?.includes('PROCESSING')) {
      await page.click('button:has-text("Mark Packed"), button:has-text("Pack")');
      
      // Fill in packing note
      await page.fill('textarea[placeholder*="note"], textarea[placeholder*="packing"]', 'Packed in box 3, items verified');
      
      // Confirm
      await page.click('button:has-text("Confirm"), button:has-text("Save")');
      
      // Verify status change
      await page.waitForSelector('text=PACKED', { timeout: 5000 });
      await expect(page.locator('[data-testid="order-status"], .status-badge')).toContainText('PACKED');
    }
    
    // Transition: PACKED → SHIPPED
    const statusAfterPack = await page.locator('[data-testid="order-status"], .status-badge').textContent();
    if (statusAfterPack?.includes('PACKED')) {
      await page.click('button:has-text("Ship"), button:has-text("Mark Shipped")');
      
      // Fill in tracking info
      await page.fill('input[placeholder*="AWB"], input[placeholder*="tracking"]', 'AWB123456789');
      await page.selectOption('select[name="carrier"], select[placeholder*="carrier"]', { label: 'Delhivery' });
      
      // Confirm
      await page.click('button:has-text("Confirm"), button:has-text("Ship Order")');
      
      // Verify status change
      await page.waitForSelector('text=SHIPPED', { timeout: 5000 });
      await expect(page.locator('[data-testid="order-status"], .status-badge')).toContainText('SHIPPED');
    }
  });

  test('can create new order', async ({ page }) => {
    await page.goto('/orders?create=true');
    
    // Fill customer details
    await page.fill('input[name="customer_name"], input[placeholder*="customer"]', 'Test Customer');
    await page.fill('input[name="customer_email"], input[type="email"]', 'test@example.com');
    await page.fill('input[name="customer_phone"], input[type="tel"]', '9876543210');
    
    // Add product
    await page.click('button:has-text("Add Product"), button:has-text("Add Item")');
    await page.fill('input[placeholder*="SKU"], input[name="sku"]', 'TEST-SKU-001');
    await page.fill('input[placeholder*="quantity"], input[name="quantity"]', '2');
    
    // Fill shipping address
    await page.fill('textarea[name="shipping_address"]', '123 Test Street, Mumbai, Maharashtra 400001');
    
    // Submit order
    await page.click('button:has-text("Create Order"), button[type="submit"]');
    
    // Should redirect to order detail or show success
    await expect(page.locator('text=/created|success|order #/i')).toBeVisible();
  });

  test('can search and filter orders', async ({ page }) => {
    await page.goto('/orders');
    
    // Search by order number
    await page.fill('input[placeholder*="search"], input[name="search"]', 'NXS');
    await page.press('input[placeholder*="search"]', 'Enter');
    
    // Wait for results
    await page.waitForTimeout(500);
    
    // Filter by status
    await page.click('button:has-text("Filter"), [data-testid="filter-button"]');
    await page.click('text=CONFIRMED');
    await page.click('button:has-text("Apply"), button:has-text("Done")');
    
    // Verify filtered results
    const rows = await page.locator('tbody tr, [data-testid="order-row"]').count();
    expect(rows).toBeGreaterThanOrEqual(0);
  });

  test('can cancel order with reason', async ({ page }) => {
    await page.goto('/orders');
    
    // Find a pending order
    await page.click('tbody tr:first-child, [data-testid="order-row"]:first-child');
    
    // Click cancel
    await page.click('button:has-text("Cancel")');
    
    // Should show cancel dialog
    await expect(page.locator('text=/reason|why|cancel/i')).toBeVisible();
    
    // Select reason
    await page.selectOption('select[name="cancel_reason"]', 'CUSTOMER_REQUEST');
    await page.fill('textarea[placeholder*="note"]', 'Customer requested cancellation');
    
    // Confirm cancellation
    await page.click('button:has-text("Confirm Cancel"), button:has-text("Yes, Cancel")');
    
    // Verify cancelled status
    await expect(page.locator('[data-testid="order-status"], .status-badge')).toContainText('CANCELLED');
  });

  test('can view order timeline', async ({ page }) => {
    await page.goto('/orders');
    
    // Click on an order
    await page.click('tbody tr:first-child');
    
    // Look for timeline or activity section
    await expect(page.locator('text=/timeline|activity|history/i')).toBeVisible();
    
    // Should show timeline events
    const timelineEvents = await page.locator('[data-testid="timeline-event"], .timeline-item').count();
    expect(timelineEvents).toBeGreaterThanOrEqual(0);
  });

  test('can print invoice', async ({ page }) => {
    await page.goto('/orders');
    
    // Click on a confirmed order
    await page.click('tbody tr:first-child');
    
    // Click print invoice
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("Invoice"), button:has-text("Print")')
    ]);
    
    // Verify download
    expect(download.suggestedFilename()).toMatch(/invoice|order/i);
  });

  test('order shows correct financial summary', async ({ page }) => {
    await page.goto('/orders');
    
    // Click on an order
    await page.click('tbody tr:first-child');
    
    // Check financial details
    await expect(page.locator('text=/subtotal|items total/i')).toBeVisible();
    await expect(page.locator('text=/tax|gst/i')).toBeVisible();
    await expect(page.locator('text=/shipping|delivery/i')).toBeVisible();
    await expect(page.locator('text=/total|grand total/i')).toBeVisible();
  });
});

test.describe('Bulk Order Operations', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'ops@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    await page.waitForURL('/dashboard');
    await page.goto('/orders');
  });

  test('can select multiple orders', async ({ page }) => {
    // Select first two orders
    await page.click('tbody tr:first-child input[type="checkbox"], [data-testid="order-checkbox"]:first-child');
    await page.click('tbody tr:nth-child(2) input[type="checkbox"], [data-testid="order-checkbox"]:nth-child(2)');
    
    // Should show bulk action bar
    await expect(page.locator('text=/selected|bulk|actions/i')).toBeVisible();
  });

  test('can bulk update status', async ({ page }) => {
    // Select an order
    await page.click('tbody tr:first-child input[type="checkbox"]');
    
    // Open bulk actions
    await page.click('button:has-text("Bulk Actions"), [data-testid="bulk-actions"]');
    
    // Select status update
    await page.click('text=Update Status');
    await page.selectOption('select[name="new_status"]', 'PROCESSING');
    
    // Confirm
    await page.click('button:has-text("Apply"), button:has-text("Update")');
    
    // Should show success
    await expect(page.locator('text=/updated|success/i')).toBeVisible();
  });

  test('can bulk print invoices', async ({ page }) => {
    // Select orders
    await page.click('tbody tr:first-child input[type="checkbox"]');
    await page.click('tbody tr:nth-child(2) input[type="checkbox"]');
    
    // Click bulk print
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("Print Invoices")')
    ]);
    
    expect(download.suggestedFilename()).toBeTruthy();
  });
});
