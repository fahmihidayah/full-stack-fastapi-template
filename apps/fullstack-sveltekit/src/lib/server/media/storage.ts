import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import { env } from "#lib/server/env"

export interface MediaPublic {
  id: string
  filename: string
  original_filename: string
  content_type: string
  size: number
  storage_backend: string
  storage_key: string
  width: number | null
  height: number | null
  alt_text: string | null
  owner_id: string
  created_at: string | null
  url: string
}

export interface MediaListPublic {
  data: MediaPublic[]
  count: number
}

function getBaseDir(): string {
  return path.resolve(env.MEDIA_LOCAL_DIR)
}

function resolveStoragePath(storageKey: string): string {
  const baseDir = getBaseDir()
  const cleanKey = storageKey.replace(/^\/+/, "")
  const target = path.resolve(baseDir, cleanKey)
  if (target !== baseDir && !target.startsWith(`${baseDir}${path.sep}`)) {
    throw new Error("Invalid storage key")
  }
  return target
}

export function sanitizeFilename(filename: string): string {
  const base = path.basename(filename).trim()
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, "-")
  return cleaned.length > 0 ? cleaned.slice(0, 200) : "upload"
}

export function buildStorageKey(filename: string): string {
  const now = new Date()
  const year = String(now.getUTCFullYear())
  const month = String(now.getUTCMonth() + 1).padStart(2, "0")
  const ext = path.extname(filename).toLowerCase().slice(0, 16)
  return `${year}/${month}/${crypto.randomUUID()}${ext}`
}

export function getMediaUrl(mediaId: string): string {
  if (env.MEDIA_LOCAL_BASE_URL) {
    return `${env.MEDIA_LOCAL_BASE_URL.replace(/\/$/, "")}/${mediaId}/file`
  }
  return `/api/media/${mediaId}/file`
}

export async function saveMediaFile(
  storageKey: string,
  buffer: Uint8Array,
): Promise<void> {
  const target = resolveStoragePath(storageKey)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, buffer)
}

export async function readMediaFile(storageKey: string): Promise<Buffer> {
  const target = resolveStoragePath(storageKey)
  return readFile(target)
}

export async function deleteMediaFile(storageKey: string): Promise<void> {
  const target = resolveStoragePath(storageKey)
  await rm(target, { force: true })
}

export async function mediaFileExists(storageKey: string): Promise<boolean> {
  try {
    const target = resolveStoragePath(storageKey)
    await stat(target)
    return true
  } catch {
    return false
  }
}
