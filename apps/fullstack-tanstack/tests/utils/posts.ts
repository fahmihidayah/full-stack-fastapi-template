import type { Page } from "@playwright/test"

export const TINY_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

export async function fillPostTitle(page: Page, title: string) {
  const titleInput = page.getByLabel("Title")
  await titleInput.fill(title)
}

export async function typePostBody(page: Page, text: string) {
  const editor = page.getByTestId("post-editor")
  await editor.click()
  await page.keyboard.type(text)
}
