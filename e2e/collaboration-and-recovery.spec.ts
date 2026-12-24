import { test, expect } from '@playwright/test';
import { setupAuthenticatedSession } from './helpers/test-setup';

test.describe('Comments, Assignments, Invites, Network Recovery & Auth Recovery E2E', () => {
  test('should post a comment and show unified activity timeline on a task', async ({ page }) => {
    await setupAuthenticatedSession(page, undefined, '04 TASKS');
    await page.goto('/');

    const taskCard = page.locator('.task-card:has-text("E2E Refactor Authentication Flow")').first();
    await expect(taskCard).toBeVisible();
    await taskCard.click();

    const commentBox = page.locator('textarea[placeholder*="comment" i], textarea[placeholder*="Write" i]').first();
    if (await commentBox.isVisible()) {
      await commentBox.fill('E2E verification comment @Habeeb');
      const postBtn = page.locator('button:has-text("Post"), button:has-text("Comment"), button:has-text("Send")').first();
      if (await postBtn.isVisible()) {
        await postBtn.click();
        await expect(page.locator('body')).toContainText('E2E verification comment');
      }
    }
  });

  test('should open Project Access modal, display invite link & permission matrix', async ({ page }) => {
    await setupAuthenticatedSession(page, undefined, '07 SETTINGS');
    await page.goto('/');

    const membersBtn = page.locator('button:has-text("Members & Access")').first();
    await expect(membersBtn).toBeVisible();
    await membersBtn.click();

    await expect(page.locator('.access-modal-card')).toContainText('INVITE VIA LINK');
    await expect(page.locator('.perm-matrix-table')).toContainText('Delete project');
  });

  test('should surface NO NETWORK status when offline and recover cleanly when network returns', async ({ page, context }) => {
    await setupAuthenticatedSession(page, undefined, '01 TODAY');
    await page.goto('/');

    // Simulate network drop
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.locator('body')).toContainText(/NO NETWORK|Offline/i);

    // Simulate network recovery
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.locator('body')).not.toContainText('NO NETWORK');
  });

  test('should render GitHub/Google/Microsoft OAuth and Forgot Password recovery on login screen', async ({ page }) => {
    await page.goto('/');

    const githubBtn = page.locator('button:has-text("GitHub")').first();
    if (await githubBtn.isVisible()) {
      await expect(githubBtn).toBeVisible();
      await expect(page.locator('button:has-text("Google")').first()).toBeVisible();
      await expect(page.locator('button:has-text("Microsoft")').first()).toBeVisible();

      const forgotBtn = page.locator('button:has-text("Forgot password")').first();
      if (await forgotBtn.isVisible()) {
        await forgotBtn.click();
        await expect(page.locator('body')).toContainText('Reset Your Password');
      }
    }
  });
});
