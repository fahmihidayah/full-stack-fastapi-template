import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { env } from "@/env"
import {
  buildStorageKey,
  deleteMediaFile,
  mediaFileExists,
  readMediaFile,
  sanitizeFilename,
  saveMediaFile,
} from "./storage"

describe("local media storage", () => {
  let tempDir: string
  const originalDir = env.MEDIA_LOCAL_DIR

  beforeAll(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "tanstack-media-test-"))
    ;(env as { MEDIA_LOCAL_DIR: string }).MEDIA_LOCAL_DIR = tempDir
  })

  afterAll(async () => {
    ;(env as { MEDIA_LOCAL_DIR: string }).MEDIA_LOCAL_DIR = originalDir
    await rm(tempDir, { recursive: true, force: true })
  })

  it("sanitizes filenames and builds dated storage keys", () => {
    expect(sanitizeFilename("../../evil file (1).png")).toBe("evil-file-1-.png")
    const key = buildStorageKey("photo.png")
    expect(key).toMatch(/^\d{4}\/\d{2}\/[0-9a-f-]+\.png$/)
  })

  it("saves, reads, checks, and deletes media files", async () => {
    const key = buildStorageKey("hello.txt")
    const bytes = new TextEncoder().encode("hello fullstack-tanstack")

    await saveMediaFile(key, bytes)
    expect(await mediaFileExists(key)).toBe(true)

    const loaded = await readMediaFile(key)
    expect(new TextDecoder().decode(loaded)).toBe("hello fullstack-tanstack")

    await deleteMediaFile(key)
    expect(await mediaFileExists(key)).toBe(false)
  })

  it("blocks path traversal keys", async () => {
    await expect(readMediaFile("../../etc/passwd")).rejects.toThrow(
      /Invalid storage key/i,
    )
  })
})
