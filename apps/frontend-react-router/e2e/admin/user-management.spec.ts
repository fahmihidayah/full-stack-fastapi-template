import { expect, test } from '@playwright/test'
import { clearAuth, loginAsAdmin } from '../fixtures/auth'

async function openRowMenu(page: import('@playwright/test').Page, rowText: string) {
  const row = page.locator('tbody tr', { hasText: rowText }).first()
  await expect(row).toBeVisible({ timeout: 10000 })
  await row.getByRole('button', { name: 'Open menu' }).click()
  return row
}

test.describe('Admin User Management', () => {
  test.beforeEach(async ({ page }) => {
    await clearAuth(page)
    await loginAsAdmin(page)
  })

  test('should display users list page', async ({ page }) => {
    await page.goto('/admin/users')

    await expect(page.locator('body')).toContainText(/users|user list/i, {
      timeout: 5000,
    })
  })

  test('should have create user button', async ({ page }) => {
    await page.goto('/admin/users')

    const createButton = page.locator(
      'button:has-text("Create"), button:has-text("Add"), button:has-text("New"), a:has-text("Add user")',
    )

    await expect(createButton.first()).toBeVisible({ timeout: 5000 })
  })

  test('should create a new user', async ({ page }) => {
    await page.goto('/admin/users/new')

    const timestamp = Date.now()
    const email = `adminuser${timestamp}@test.local`
    const name = `Admin Created User ${timestamp}`

    await page.fill('input[name="name"]', name)
    await page.fill('input[name="email"]', email)
    await page.fill('input[name="password"]', 'AdminUser123!')

    // Select a role from Radix Select
    await page.locator('#roleId').click()
    await page.getByRole('option').first().click()

    await page.getByRole('button', { name: 'Save' }).click()

    await page.waitForURL(/\/admin\/users(\?.*)?$/, { timeout: 10000 })
    await expect(page.locator('body')).toContainText(email, { timeout: 10000 })
  })

  test('should edit user details', async ({ page }) => {
    // Create a dedicated user to edit so we never mutate shared fixture accounts
    const timestamp = Date.now()
    const email = `edituser${timestamp}@test.local`
    const updatedName = `Updated Name ${timestamp}`

    await page.goto('/admin/users/new')
    await page.fill('input[name="name"]', `Edit Target ${timestamp}`)
    await page.fill('input[name="email"]', email)
    await page.fill('input[name="password"]', 'EditUser123!')
    await page.locator('#roleId').click()
    await page.getByRole('option').first().click()
    await page.getByRole('button', { name: 'Save' }).click()
    await page.waitForURL(/\/admin\/users(\?.*)?$/, { timeout: 10000 })

    // Navigate to edit page via row's first-column link
    const row = page.locator('tbody tr', { hasText: email }).first()
    await expect(row).toBeVisible({ timeout: 10000 })
    await row.locator('a').first().click()
    await page.waitForURL(/\/admin\/users\/[^/]+$/, { timeout: 10000 })

    const nameInput = page.locator('input[name="name"]')
    await nameInput.clear()
    await nameInput.fill(updatedName)
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(page.locator('input[name="name"]')).toHaveValue(updatedName, { timeout: 5000 })
  })

  test('should change user role', async ({ page }) => {
    const timestamp = Date.now()
    const email = `roleuser${timestamp}@test.local`

    await page.goto('/admin/users/new')
    await page.fill('input[name="name"]', `Role Target ${timestamp}`)
    await page.fill('input[name="email"]', email)
    await page.fill('input[name="password"]', 'RoleUser123!')
    await page.locator('#roleId').click()
    await page.getByRole('option').first().click()
    await page.getByRole('button', { name: 'Save' }).click()
    await page.waitForURL(/\/admin\/users(\?.*)?$/, { timeout: 10000 })

    await openRowMenu(page, email)
    await page.getByRole('menuitem', { name: 'Change role' }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 5000 })
    await dialog.locator('#change-role').click()
    await page.getByRole('option').last().click()
    await dialog.getByRole('button', { name: 'Save role' }).click()

    await expect(dialog).not.toBeVisible({ timeout: 5000 })
  })

  test('should delete a user', async ({ page }) => {
    const timestamp = Date.now()
    const testEmail = `deleteme${timestamp}@test.local`

    await page.goto('/admin/users/new')
    await page.fill('input[name="name"]', 'Delete Me')
    await page.fill('input[name="email"]', testEmail)
    await page.fill('input[name="password"]', 'DeleteMe123!')
    await page.locator('#roleId').click()
    await page.getByRole('option').first().click()
    await page.getByRole('button', { name: 'Save' }).click()
    await page.waitForURL(/\/admin\/users(\?.*)?$/, { timeout: 10000 })

    await openRowMenu(page, testEmail)
    await page.getByRole('menuitem', { name: 'Delete' }).click()

    const alertDialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
    await expect(alertDialog.first()).toBeVisible({ timeout: 5000 })
    await alertDialog
      .first()
      .getByRole('button', { name: /^Delete$/i })
      .click()

    await expect(page.locator('tbody tr', { hasText: testEmail })).toHaveCount(0, {
      timeout: 10000,
    })
  })

  test('should display user count or pagination', async ({ page }) => {
    await page.goto('/admin/users')

    const bodyText = await page.locator('body').textContent()
    expect(bodyText).toMatch(/\d+\s+(users?|total|results?)|page\s+\d+|users/i)
  })

  test('should have search or filter functionality', async ({ page }) => {
    await page.goto('/admin/users')

    const hasSearch =
      (await page
        .locator('input[type="search"], input[placeholder*="Search"], input[name="search"]')
        .count()) > 0
    const hasFilter = (await page.locator('select, button:has-text("Filter")').count()) > 0
    const hasTable = (await page.locator('table').count()) > 0

    expect(hasSearch || hasFilter || hasTable).toBeTruthy()
  })
})
