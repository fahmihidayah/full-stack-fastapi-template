import { expect, test } from '@playwright/test'
import { clearAuth, loginAsAdmin } from '../fixtures/auth'

// Valid 1x1 transparent PNG
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

test.describe('Admin Media Management', () => {
  test.beforeEach(async ({ page }) => {
    await clearAuth(page)
    await loginAsAdmin(page)
  })

  test('should upload, edit alt text, and delete media', async ({ page }) => {
    const timestamp = Date.now()
    const altText = `E2E Upload ${timestamp}`
    const updatedAltText = `E2E Upload Updated ${timestamp}`

    // Upload new media
    await page.goto('/admin/media/new')
    await expect(page.getByRole('heading', { name: /upload media/i })).toBeVisible()

    await page.locator('input[type="file"][name="file"]').setInputFiles({
      name: `e2e-pixel-${timestamp}.png`,
      mimeType: 'image/png',
      buffer: TINY_PNG_BUFFER,
    })
    await page.fill('input[name="alt"]', altText)
    await page.getByRole('button', { name: /save media/i }).click()

    await page.waitForURL(/\/admin\/media(\?.*)?$/, { timeout: 10000 })
    const mediaRow = page.locator('tbody tr', { hasText: `e2e-pixel-${timestamp}` }).first()
    await expect(mediaRow).toBeVisible({ timeout: 10000 })

    // Edit media alt text
    await mediaRow.locator('a').first().click()
    await page.waitForURL(/\/admin\/media\/[^/]+$/, { timeout: 10000 })

    const altInput = page.locator('input[name="alt"]')
    await altInput.clear()
    await altInput.fill(updatedAltText)
    await page.getByRole('button', { name: /save/i }).click()

    await page.waitForURL(/\/admin\/media(\?.*)?$/, { timeout: 10000 })

    // Delete media
    const rowToDelete = page.locator('tbody tr', { hasText: `e2e-pixel-${timestamp}` }).first()
    await expect(rowToDelete).toBeVisible({ timeout: 10000 })
    await rowToDelete.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()

    const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await expect(dialog.first()).toBeVisible({ timeout: 5000 })
    await dialog
      .first()
      .getByRole('button', { name: /^Delete$/i })
      .click()

    await expect(page.locator('tbody tr', { hasText: `e2e-pixel-${timestamp}` })).toHaveCount(0, {
      timeout: 10000,
    })
  })
})
