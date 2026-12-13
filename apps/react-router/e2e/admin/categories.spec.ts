import { expect, test } from '@playwright/test'
import { clearAuth, loginAsAdmin } from '../fixtures/auth'

test.describe('Admin Categories Management', () => {
  test.beforeEach(async ({ page }) => {
    await clearAuth(page)
    await loginAsAdmin(page)
  })

  test('should list, create, edit, and delete a category', async ({ page }) => {
    const timestamp = Date.now()
    const title = `E2E Category ${timestamp}`
    const updatedTitle = `E2E Category Updated ${timestamp}`

    // List page
    await page.goto('/admin/categories')
    await expect(page.getByRole('heading', { name: /categories/i })).toBeVisible()
    await page.getByRole('link', { name: /add category/i }).click()
    await page.waitForURL(/\/admin\/categories\/new/)

    // Create category
    await page.fill('input[name="title"]', title)
    await page.getByRole('button', { name: 'Save' }).click()
    await page.waitForURL(/\/admin\/categories(\?.*)?$/, { timeout: 10000 })
    await expect(page.locator('tbody')).toContainText(title, { timeout: 10000 })

    // Edit category
    const createdRow = page.locator('tbody tr', { hasText: title }).first()
    await createdRow.locator('a').first().click()
    await page.waitForURL(/\/admin\/categories\/[^/]+$/, { timeout: 10000 })

    const titleInput = page.locator('input[name="title"]')
    await titleInput.clear()
    await titleInput.fill(updatedTitle)
    await page.getByRole('button', { name: 'Save' }).click()
    await page.waitForURL(/\/admin\/categories(\?.*)?$/, { timeout: 10000 })
    await expect(page.locator('tbody')).toContainText(updatedTitle, { timeout: 10000 })

    // Delete category
    const updatedRow = page.locator('tbody tr', { hasText: updatedTitle }).first()
    await updatedRow.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()

    const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await expect(dialog.first()).toBeVisible({ timeout: 5000 })
    await dialog
      .first()
      .getByRole('button', { name: /^Delete$/i })
      .click()

    await expect(page.locator('tbody tr', { hasText: updatedTitle })).toHaveCount(0, {
      timeout: 10000,
    })
  })
})
