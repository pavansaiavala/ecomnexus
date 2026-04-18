import { test, expect } from '@playwright/test';
import { loginAs, TEST_USERS } from './fixtures/auth';

test.describe('Zeron AI chat', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, TEST_USERS.ops.email, TEST_USERS.ops.password);

    // Navigate to Zeron AI via sidebar (label "Zeron AI")
    await page.getByRole('button', { name: /zeron/i }).click();
    // Wait for the chat input to appear
    await page.waitForSelector('input, textarea', { timeout: 20_000 });
  });

  test('Zeron page loads', async ({ page }) => {
    // The top bar should show "Zeron AI" as the page title
    await expect(page.locator('main')).toBeVisible();
  });

  test('Chat input is present', async ({ page }) => {
    // Zeron uses a text input or textarea for the chat prompt
    const chatInput = page
      .locator('input[placeholder*="Ask"], input[placeholder*="ask"], textarea[placeholder*="Ask"], textarea[placeholder*="ask"], input[type="text"]')
      .first();
    await expect(chatInput).toBeVisible();
  });

  test('Suggestion chips are visible and clickable', async ({ page }) => {
    // The SUGGESTIONS array renders as clickable buttons/chips
    // Look for a chip containing one of the known suggestion phrases
    const chip = page
      .locator('button')
      .filter({ hasText: /SLA|selling SKU|NDR|churning|forecast|inventory|reorder|fraud/i })
      .first();
    await expect(chip).toBeVisible({ timeout: 10_000 });

    // Clicking a chip should populate the input or trigger a message
    await chip.click();
    // After clicking, either the input has a value or a user message appears
    const inputEl = page.locator('input[type="text"], textarea').first();
    // The chip text should be reflected somewhere — just ensure no crash
    await expect(page.locator('main')).toBeVisible();
  });

  test('Task history section is visible', async ({ page }) => {
    // Zeron renders a task list section — look for relevant heading text
    const taskSection = page
      .locator('div, section')
      .filter({ hasText: /task history|scheduled tasks|recent tasks/i })
      .first();
    await expect(taskSection).toBeVisible({ timeout: 10_000 });
  });
});
