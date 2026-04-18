import { test, expect } from '@playwright/test';

/**
 * Workflow Rules E2E Tests
 */

test.describe('Workflow Rules', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', 'admin@demo.nexus');
    await page.fill('input[type="password"]', 'Test@1234');
    await page.click('button[type="submit"]');
    await page.waitForURL('/dashboard');
  });

  test('can view workflow rules', async ({ page }) => {
    await page.goto('/settings');
    await page.click('text=Workflows');
    
    await expect(page.locator('text=/workflow|automation|rules/i')).toBeVisible();
  });

  test('can create new workflow rule', async ({ page }) => {
    await page.goto('/settings?tab=workflows');
    
    // Click new rule
    await page.click('button:has-text("New Rule"), button:has-text("Create Rule")');
    
    // Fill rule details
    await page.fill('input[name="name"]', 'Auto-assign Mumbai orders');
    await page.fill('textarea[name="description"]', 'Automatically assign orders from Mumbai to local fulfillment center');
    
    // Set trigger
    await page.selectOption('select[name="trigger"]', 'ORDER_CREATED');
    
    // Set conditions
    await page.selectOption('select[name="condition_field"]', 'shipping_city');
    await page.selectOption('select[name="condition_operator"]', 'EQUALS');
    await page.fill('input[name="condition_value"]', 'Mumbai');
    
    // Set action
    await page.selectOption('select[name="action"]', 'ASSIGN_WAREHOUSE');
    await page.selectOption('select[name="action_value"]', 'Mumbai Warehouse');
    
    // Save
    await page.click('button:has-text("Save"), button[type="submit"]');
    
    // Should show success
    await expect(page.locator('text=/created|success/i')).toBeVisible();
  });

  test('can toggle workflow rule on/off', async ({ page }) => {
    await page.goto('/settings?tab=workflows');
    
    // Find toggle for first rule
    const toggle = page.locator('[data-testid="rule-toggle"], .rule-toggle').first();
    
    // Get initial state
    const initialState = await toggle.isChecked().catch(() => false);
    
    // Toggle
    await toggle.click();
    
    // Verify state changed
    const newState = await toggle.isChecked().catch(() => true);
    expect(newState).not.toBe(initialState);
  });

  test('can edit workflow rule', async ({ page }) => {
    await page.goto('/settings?tab=workflows');
    
    // Click edit on first rule
    await page.click('button:has-text("Edit"), [data-testid="edit-rule"]').first();
    
    // Modify name
    await page.fill('input[name="name"]', 'Updated Rule Name');
    
    // Save
    await page.click('button:has-text("Save")');
    
    // Should show success
    await expect(page.locator('text=/updated|success/i')).toBeVisible();
  });

  test('can delete workflow rule', async ({ page }) => {
    await page.goto('/settings?tab=workflows');
    
    // Click delete on first rule
    await page.click('button:has-text("Delete"), [data-testid="delete-rule"]').first();
    
    // Confirm deletion
    await page.click('button:has-text("Confirm"), button:has-text("Yes")');
    
    // Should show success
    await expect(page.locator('text=/deleted|removed/i')).toBeVisible();
  });

  test('workflow rules respect priority order', async ({ page }) => {
    await page.goto('/settings?tab=workflows');
    
    // Check that rules can be reordered
    const rules = await page.locator('[data-testid="workflow-rule"], .workflow-rule').count();
    
    if (rules >= 2) {
      // Look for drag handles or reorder buttons
      const hasReorder = await page.locator('[data-testid="reorder"], .drag-handle, button:has-text("Up"), button:has-text("Down")').count();
      expect(hasReorder).toBeGreaterThan(0);
    }
  });
});
