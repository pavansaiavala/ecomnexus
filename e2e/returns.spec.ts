import { test, expect } from '@playwright/test';

/**
 * Returns & Refunds E2E Tests
 */

test.describe('Returns Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'cs@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    await page.waitForURL('/dashboard');
  });

  test('can view returns list', async ({ page }) => {
    await page.goto('/returns');
    
    await expect(page.locator('h1:has-text("Returns"), h2:has-text("Returns")')).toBeVisible();
  });

  test('can process return request', async ({ page }) => {
    await page.goto('/returns');
    
    // Click on pending return
    await page.click('tbody tr:first-child, [data-testid="return-row"]:first-child');
    
    // Approve return
    await page.click('button:has-text("Approve"), button:has-text("Accept")');
    
    // Should show success
    await expect(page.locator('text=/approved|success/i')).toBeVisible();
  });

  test('can perform QC on returned item', async ({ page }) => {
    await page.goto('/returns');
    
    // Find return awaiting QC
    await page.click('tbody tr:first-child');
    
    // Perform QC
    await page.click('button:has-text("QC Check"), button:has-text("Quality Check")');
    
    // Select grade
    await page.selectOption('select[name="grade"]', 'A');
    await page.fill('textarea[name="qc_notes"]', 'Item in good condition');
    
    // Submit
    await page.click('button:has-text("Submit")');
    
    // Should show success
    await expect(page.locator('text=/graded|success/i')).toBeVisible();
  });

  test('can initiate refund', async ({ page }) => {
    await page.goto('/returns');
    
    // Click on approved return
    await page.click('tbody tr:first-child');
    
    // Initiate refund
    await page.click('button:has-text("Refund"), button:has-text("Process Refund")');
    
    // Confirm refund amount
    await page.click('button:has-text("Confirm")');
    
    // Should show success
    await expect(page.locator('text=/refunded|success/i')).toBeVisible();
  });

  test('can reject return with reason', async ({ page }) => {
    await page.goto('/returns');
    
    // Click on return
    await page.click('tbody tr:first-child');
    
    // Reject
    await page.click('button:has-text("Reject"), button:has-text("Decline")');
    
    // Provide reason
    await page.selectOption('select[name="rejection_reason"]', 'BEYOND_POLICY');
    await page.fill('textarea[name="notes"]', 'Return request beyond 7-day policy');
    
    // Confirm
    await page.click('button:has-text("Confirm Reject")');
    
    // Should show rejected status
    await expect(page.locator('text=/rejected|declined/i')).toBeVisible();
  });
});
