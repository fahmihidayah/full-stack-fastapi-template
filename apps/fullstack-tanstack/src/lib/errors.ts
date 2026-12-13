export const UNAUTHORIZED_ERROR_PREFIX = "[UNAUTHORIZED] "

export function getServerErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const body = (err as { body?: { message?: string } }).body
    if (body?.message) return body.message
    const message = (err as { message?: string }).message
    if (message) return message
  }
  return fallback
}
