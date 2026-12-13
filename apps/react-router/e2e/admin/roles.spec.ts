import { expect, test } from '@playwright/test'
import { clearAuth, loginAsAdmin } from '../fixtures/auth'

test.describe('Admin Roles Management', () => {
  test.beforeEach(async ({ page }) => {
    await clearAuth(page)
    await loginAsAdmin(page)
  })

  test('should list, create, edit, and delete a custom role', async ({ page }) => {
    const timestamp = Date.now()
    const roleName = `E2E Role ${timestamp}`
    const roleDescription = `Custom E2E role created at ${timestamp}`
    const updatedDescription = `Updated E2E role description ${timestamp}`

    // Roles list
    await page.goto('/admin/roles')
    await expect(page.getByRole('heading', { name: /roles/i })).toBeVisible()
    await page.getByRole('link', { name: /add role/i }).click()
    await page.waitForURL(/\/admin\/roles\/new/)

    // Create role
    await page.fill('input[name="name"]', roleName)
    await page.fill('textarea[name="description"]', roleDescription)
    await page.getByRole('button', { name: 'Save' }).click()

    await page.waitForURL(/\/admin\/roles(\?.*)?$/, { timeout: 10000 })
    const createdRow = page.locator('tbody tr', { hasText: roleName }).first()
    await expect(createdRow).toBeVisible({ timeout: 10000 })

    // Edit role
    await createdRow.locator('a').first().click()
    await page.waitForURL(/\/admin\/roles\/[^/]+$/, { timeout: 10000 })

    const descInput = page.locator('textarea[name="description"]')
    await descInput.clear()
    await descInput.fill(updatedDescription)
    await page.getByRole('button', { name: 'Save' }).click()

    await page.waitForURL(/\/admin\/roles(\?.*)?$/, { timeout: 10000 })
    await expect(page.locator('tbody')).toContainText(updatedDescription, { timeout: 10000 })

    // Delete role
    const updatedRow = page.locator('tbody tr', { hasText: roleName }).first()
    await updatedRow.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()

    const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await expect(dialog.first()).toBeVisible({ timeout: 5000 })
    await dialog
      .first()
      .getByRole('button', { name: /^Delete$/i })
      .click()

    await expect(page.locator('tbody tr', { hasText: roleName })).toHaveCount(0, {
      timeout: 10000,
    })
  })
})
