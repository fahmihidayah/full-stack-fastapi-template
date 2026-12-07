import { expect, test } from "@playwright/test"
import { fillPostTitle, TINY_PNG_BUFFER, typePostBody } from "./utils/posts"
import { createUser } from "./utils/privateApi"
import { randomEmail, randomItemTitle, randomPassword } from "./utils/random"
import { logInUser } from "./utils/user"

test("Posts feed shows heading, tabs, and Write link", async ({ page }) => {
  await page.goto("/admin/posts")
  await expect(page.getByRole("heading", { name: "Posts" })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Published" })).toBeVisible()
  await expect(page.getByRole("tab", { name: "My drafts" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Write" })).toBeVisible()
})

test.describe("Posts authoring and lifecycle", () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  let authorEmail: string
  const authorPassword = randomPassword()
  let otherEmail: string
  const otherPassword = randomPassword()

  test.beforeAll(async () => {
    authorEmail = randomEmail()
    otherEmail = randomEmail()
    await createUser({ email: authorEmail, password: authorPassword })
    await createUser({ email: otherEmail, password: otherPassword })
  })

  test("Validation toasts on empty title and empty body", async ({ page }) => {
    await logInUser(page, authorEmail, authorPassword)
    await page.goto("/admin/posts/new", { waitUntil: "networkidle" })

    await page.getByRole("button", { name: "Save draft" }).click()
    await expect(page.getByText("Title is required")).toBeVisible()

    await fillPostTitle(page, "Only Title")
    await page.getByRole("button", { name: "Publish" }).click()
    await expect(page.getByText("Content is required to publish")).toBeVisible()
  })

  test("Rich formatting, link dialog, image upload, publish, search, edit, unpublish, and delete", async ({
    page,
  }) => {
    await logInUser(page, authorEmail, authorPassword)
    await page.goto("/admin/posts/new", { waitUntil: "networkidle" })

    const title = `Rich Post ${randomItemTitle()}`
    await fillPostTitle(page, title)

    // Markdown shortcut ### -> h3
    const editor = page.getByTestId("post-editor")
    await editor.click()
    await page.keyboard.type("### Section Heading")
    await expect(editor.locator("h3")).toContainText("Section Heading")
    await page.keyboard.press("Enter")

    // Inline formatting & link dialog
    await page.keyboard.type("Bold and LinkText")
    await page.keyboard.down("Shift")
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("ArrowLeft")
    }
    await page.keyboard.up("Shift")
    await expect(page.getByTestId("floating-toolbar")).toBeVisible()
    await page.getByTestId("floating-toolbar").getByLabel("Bold").click()

    // Open link dialog and verify javascript: rejection + normalization
    await page
      .getByRole("toolbar", { name: "Formatting toolbar" })
      .first()
      .getByLabel("Link")
      .click()
    await page.getByLabel("URL").fill("javascript:alert(1)")
    await page.getByRole("button", { name: "Apply" }).click()
    await expect(page.getByText("Please enter a valid URL")).toBeVisible()

    await page.getByLabel("URL").fill("example.com/docs")
    await page.getByRole("button", { name: "Apply" }).click()

    // Upload image
    await page.getByTestId("editor-image-input").setInputFiles({
      name: "pixel.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUFFER,
    })
    await expect(editor.locator("img")).toBeVisible()

    // Publish
    await page.getByRole("button", { name: "Publish" }).click()
    await expect(page.getByText("Post published successfully")).toBeVisible()
    await expect(page.getByRole("heading", { name: title })).toBeVisible()
    const content = page.getByTestId("post-content")
    await expect(content.locator("h3")).toContainText("Section Heading")
    await expect(content.locator("a")).toHaveAttribute(
      "href",
      "https://example.com/docs",
    )
    await expect(content.locator("img")).toBeVisible()

    const postUrl = page.url()

    // Search in feed
    await page.goto("/admin/posts")
    await page.getByPlaceholder("Search posts...").fill(title)
    await expect(page.getByTestId("post-card").first()).toContainText(title)

    // Edit & Unpublish -> My drafts -> Delete
    await page.goto(postUrl)
    await page.getByRole("link", { name: "Edit" }).click()
    await page.getByRole("button", { name: "Unpublish" }).click()
    await expect(page.getByText("Draft saved")).toBeVisible()

    await page.goto("/admin/posts?tab=drafts")
    await expect(page.getByTestId("post-card").first()).toContainText(title)
    await page.getByRole("link", { name: title }).click()

    await page.getByRole("button", { name: "Delete" }).click()
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete" })
      .click()
    await expect(page.getByText("Post deleted successfully")).toBeVisible()
  })

  test("Multi-user isolation for published posts and drafts", async ({
    page,
  }) => {
    await logInUser(page, authorEmail, authorPassword)

    // Create a draft
    await page.goto("/admin/posts/new", { waitUntil: "networkidle" })
    const draftTitle = `Private Draft ${randomItemTitle()}`
    await fillPostTitle(page, draftTitle)
    await typePostBody(page, "Secret draft body")
    await page.getByRole("button", { name: "Save draft" }).click()
    await expect(page.getByText("Draft saved")).toBeVisible()
    const draftId = page.url().split("/admin/posts/")[1].split("/")[0]

    // Create a published post
    await page.goto("/admin/posts/new", { waitUntil: "networkidle" })
    const pubTitle = `Public Story ${randomItemTitle()}`
    await fillPostTitle(page, pubTitle)
    await typePostBody(page, "Public body text")
    await page.getByRole("button", { name: "Publish" }).click()
    await expect(page.getByText("Post published successfully")).toBeVisible()
    const pubId = page.url().split("/admin/posts/")[1].split("/")[0]

    // Switch to another regular user
    await page.context().clearCookies()
    await logInUser(page, otherEmail, otherPassword)

    // Other user cannot see author's draft
    await page.goto(`/admin/posts/${draftId}`)
    await expect(page.getByText("Post not found")).toBeVisible()

    // Other user can read published post but cannot see Edit/Delete
    await page.goto(`/admin/posts/${pubId}`)
    await expect(page.getByRole("heading", { name: pubTitle })).toBeVisible()
    await expect(page.getByRole("link", { name: "Edit" })).not.toBeVisible()
    await expect(page.getByRole("button", { name: "Delete" })).not.toBeVisible()

    // Visiting /edit redirects back to /admin/posts/:id
    await page.goto(`/admin/posts/${pubId}/edit`)
    await expect(page).toHaveURL(new RegExp(`/admin/posts/${pubId}$`))
  })
})
