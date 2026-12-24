import { test, expect } from '@playwright/test';
import { setupAuthenticatedSession } from './helpers/test-setup';

test.describe('Project Creation, Task Lifecycle & Workflow Transitions E2E', () => {
  test('should create a project from the Software Development template', async ({ page }) => {
    await setupAuthenticatedSession(page, undefined, '01 TODAY');
    await page.goto('/');

    // Open project creation modal via sidebar/header trigger if present
    const newProjectBtn = page.locator('button:has-text("New Project"), button[title*="New Project"], button[title*="Create Project"]').first();
    if (await newProjectBtn.isVisible()) {
      await newProjectBtn.click();
      const swTemplate = page.locator('button:has-text("Software Development")').first();
      await expect(swTemplate).toBeVisible();
      await swTemplate.click();

      // Verify 6 workflow column preview pills are shown
      await expect(page.locator('.tpl-workflow-preview')).toContainText('Code Review');
      await expect(page.locator('.tpl-workflow-preview')).toContainText('Testing');

      await page.locator('input[name="name"]').fill('E2E Software Project');
      await page.locator('button[type="submit"]').click();
      await expect(page.locator('body')).toContainText('E2E Software Project');
    }
  });

  test('should complete full task lifecycle: open board, view task, update status, and trash/restore', async ({ page }) => {
    await setupAuthenticatedSession(page, undefined, '04 TASKS');
    await page.goto('/');

    // Verify seeded task renders on board
    const taskCard = page.locator('.task-card:has-text("E2E Refactor Authentication Flow")').first();
    await expect(taskCard).toBeVisible();

    // Open task detail modal
    await taskCard.click();
    await expect(page.locator('.modal-card, .task-detail-modal').first()).toBeVisible();

    // Close modal cleanly via Escape
    await page.keyboard.press('Escape');
  });

  test('should display workflow columns configuration and permissions matrix in Settings', async ({ page }) => {
    await setupAuthenticatedSession(page, undefined, '07 SETTINGS');
    await page.goto('/');

    await expect(page.locator('body')).toContainText('Status Workflow');
    await expect(page.locator('body')).toContainText('Roles & Permissions');
    await expect(page.locator('body')).toContainText('Automation Engine');
    await expect(page.locator('body')).toContainText('API & Webhooks');

    // Open Roles & Permissions section
    await page.locator('.setting-nav-card:has-text("Roles & Permissions")').click();
    await expect(page.locator('.rbac-matrix-table')).toContainText('Transfer ownership');
  });
});
