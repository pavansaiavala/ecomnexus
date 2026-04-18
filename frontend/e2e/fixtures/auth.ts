import { type Page } from '@playwright/test';

export const TEST_USERS = {
  ops: { email: 'ops@unicom.test', password: 'Test1234!' },
  warehouse: { email: 'warehouse@unicom.test', password: 'Test1234!' },
};

/**
 * Logs in via the UI login form and waits for the sidebar to appear.
 */
export async function loginAs(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto('/');

  // Wait for login form
  await page.waitForSelector('input[type="email"]', { timeout: 15_000 });

  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');

  // Wait until the sidebar renders — confirms successful login
  await page.waitForSelector('aside', { timeout: 20_000 });
}

/**
 * Injects a fake access token into localStorage so that the AuthContext
 * skips the login screen.  Useful when you want to test a page directly
 * without going through the full auth flow (call BEFORE goto).
 */
export async function setFakeToken(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('nexus_access_token', 'playwright-fake-token');
  });
}
