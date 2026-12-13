import { expect, test } from '@playwright/test'
import { clearAuth, loginAsUser, testUsers } from '../fixtures/auth'

test.describe('Profile Management', () => {
  test.beforeEach(async ({ page }) => {
    await clearAuth(page)
    await loginAsUser(page)
  })

  test('should display user settings page', async ({ page }) => {
    await page.goto('/account/settings')

    await expect(page.locator('body')).toContainText(/settings|profile/i)
  })

  test('should update profile name', async ({ page }) => {
    await page.goto('/account/settings')

    const newName = `Updated Name ${Date.now()}`

    const nameInput = page.locator('input[name="name"]').first()
    await nameInput.clear()
    await nameInput.fill(newName)

    await page.locator('button[type="submit"]').first().click()

    await expect(page.locator('body')).toContainText(/success|updated|saved/i, {
      timeout: 5000,
    })

    await page.reload()
    await expect(nameInput).toHaveValue(newName)
  })

  test('should validate empty name', async ({ page }) => {
    await page.goto('/account/settings')

    const nameInput = page.locator('input[name="name"]').first()
    await nameInput.clear()

    await page.locator('button[type="submit"]').first().click()

    const isInvalid = await nameInput.evaluate(
      (el: HTMLInputElement) => !el.validity.valid || el.getAttribute('aria-invalid') === 'true',
    )
    expect(isInvalid).toBe(true)
  })

  test('should display current email', async ({ page }) => {
    await page.goto('/account/settings')

    await expect(page.locator('#current-email')).toHaveValue(testUsers.user.email)
  })

  test('should initiate email change process and validate inputs', async ({ page }) => {
    await page.goto('/account/settings')

    const newEmailInput = page.locator('input[name="newEmail"]')
    const currentPasswordInput = page.locator('input[name="currentPassword"]')

    await expect(newEmailInput).toBeVisible()
    await expect(currentPasswordInput).toBeVisible()

    // Submitting the same email as current should return a validation error
    await newEmailInput.fill(testUsers.user.email)
    await currentPasswordInput.fill(testUsers.user.password)

    const emailForm = newEmailInput.locator('xpath=ancestor::form')
    await emailForm.locator('button[type="submit"]').click()

    await expect(emailForm).toContainText(/different|same|already/i, {
      timeout: 5000,
    })
  })

  test('should change password successfully and restore original password', async ({ page }) => {
    await page.goto('/account/settings')

    await page.locator('a[href="/account/settings/change-password"]').click()
    await page.waitForURL(/\/account\/settings\/change-password/, { timeout: 5000 })

    const originalPassword = testUsers.user.password
    const newPassword = 'NewPassword123!@#$'

    await page.fill('input[name="currentPassword"]', originalPassword)
    await page.fill('input[name="newPassword"]', newPassword)
    await page.fill('input[name="confirmPassword"]', newPassword)
    await page.locator('button[type="submit"]').click()

    await expect(page.locator('body')).toContainText(
      /success|password.*changed|password.*updated/i,
      { timeout: 10000 },
    )

    // Restore the fixture password so other tests remain unaffected
    await page.fill('input[name="currentPassword"]', newPassword)
    await page.fill('input[name="newPassword"]', originalPassword)
    await page.fill('input[name="confirmPassword"]', originalPassword)
    await page.locator('button[type="submit"]').click()

    await expect(page.locator('body')).toContainText(
      /success|password.*changed|password.*updated/i,
      { timeout: 10000 },
    )
  })

  test('should have account deletion option', async ({ page }) => {
    await page.goto('/account/settings')

    const deleteButton = page.locator(
      'button:has-text("Delete"), button:has-text("Delete account"), button:has-text("Close account")',
    )

    await expect(deleteButton.first()).toBeVisible({ timeout: 5000 })
  })

  test('should require confirmation for account deletion', async ({ page }) => {
    await page.goto('/account/settings')

    const deleteTrigger = page.locator('button:has-text("Delete account")').first()
    await deleteTrigger.click()

    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toBeVisible({ timeout: 5000 })

    const confirmInput = dialog.locator('input[name="confirmation"]')
    const confirmSubmit = dialog.locator('button[type="submit"]')

    await expect(confirmInput).toBeVisible()
    await expect(confirmSubmit).toBeDisabled()

    // Mismatched email keeps submit disabled
    await confirmInput.fill('wrong@example.com')
    await expect(confirmSubmit).toBeDisabled()

    // Matching email enables submit
    await confirmInput.fill(testUsers.user.email)
    await expect(confirmSubmit).toBeEnabled()

    // Cancel closes dialog without deleting account
    await dialog.getByRole('button', { name: /cancel/i }).click()
    await expect(dialog).not.toBeVisible({ timeout: 5000 })
  })
})
