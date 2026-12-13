import { expect, test } from '@playwright/test'
import { clearAuth, loginAsAdmin } from '../fixtures/auth'

test.describe('Admin Posts Management', () => {
  test.beforeEach(async ({ page }) => {
    await clearAuth(page)
    await loginAsAdmin(page)
  })

  test('should create, search, edit, and delete a post', async ({ page }) => {
    const timestamp = Date.now()
    const categoryTitle = `Posts E2E Cat ${timestamp}`
    const postTitle = `E2E Post ${timestamp}`
    const updatedPostTitle = `E2E Post Updated ${timestamp}`

    // Ensure a category exists for the post
    await page.goto('/admin/categories/new')
    await page.fill('input[name="title"]', categoryTitle)
    await page.getByRole('button', { name: 'Save' }).click()
    await page.waitForURL(/\/admin\/categories(\?.*)?$/, { timeout: 10000 })

    // Navigate to Posts -> Add post
    await page.goto('/admin/posts')
    await expect(page.getByRole('heading', { name: /posts/i })).toBeVisible()
    await page.getByRole('link', { name: /add post/i }).click()
    await page.waitForURL(/\/admin\/posts\/new/)

    // Fill post form & Lexical editor
    await page.fill('input[name="title"]', postTitle)
    await page.locator('select[name="categoryId"]').selectOption({ label: categoryTitle })
    const editor = page.locator('[contenteditable="true"]').first()
    await editor.click()
    await page.keyboard.type('This is an E2E test post body.')

    await page.getByRole('button', { name: /save post/i }).click()
    await page.waitForURL(/\/admin\/posts(\?.*)?$/, { timeout: 10000 })

    // Search for the created post
    await page.fill('input[name="search"]', postTitle)
    await page.getByRole('button', { name: 'Search' }).click()
    const postRow = page.locator('tbody tr', { hasText: postTitle }).first()
    await expect(postRow).toBeVisible({ timeout: 10000 })

    // Edit post via row action menu
    await postRow.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    await page.waitForURL(/\/admin\/posts\/[^/]+$/, { timeout: 10000 })

    const titleInput = page.locator('input[name="title"]')
    await titleInput.clear()
    await titleInput.fill(updatedPostTitle)
    await page.getByRole('button', { name: /save post/i }).click()
    await page.waitForURL(/\/admin\/posts(\?.*)?$/, { timeout: 10000 })
    await expect(page.locator('tbody')).toContainText(updatedPostTitle, { timeout: 10000 })

    // Delete post
    const updatedRow = page.locator('tbody tr', { hasText: updatedPostTitle }).first()
    await updatedRow.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()

    const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await expect(dialog.first()).toBeVisible({ timeout: 5000 })
    await dialog
      .first()
      .getByRole('button', { name: /^Delete$/i })
      .click()

    await expect(page.locator('tbody tr', { hasText: updatedPostTitle })).toHaveCount(0, {
      timeout: 10000,
    })

    // Cleanup category
    await page.goto('/admin/categories')
    const catRow = page.locator('tbody tr', { hasText: categoryTitle }).first()
    if ((await catRow.count()) > 0) {
      await catRow.getByRole('button', { name: 'Open menu' }).click()
      await page.getByRole('menuitem', { name: 'Delete' }).click()
      const catDialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
      await catDialog
        .first()
        .getByRole('button', { name: /^Delete$/i })
        .click()
    }
  })
})
