import { AxiosError } from "axios"
import { m } from "@/paraglide/messages"

export const UNAUTHORIZED_ERROR_PREFIX = "[UNAUTHORIZED] "

function extractErrorMessage(err: Error): string {
  if (err instanceof AxiosError) {
    const errDetail = (err.response?.data as { detail?: unknown } | undefined)
      ?.detail
    if (Array.isArray(errDetail) && errDetail.length > 0) {
      return (errDetail[0] as { msg?: string }).msg || err.message
    }
    if (typeof errDetail === "string") {
      return errDetail
    }
    return err.message
  }
  if (err instanceof Error && err.message) {
    if (err.message.startsWith(UNAUTHORIZED_ERROR_PREFIX)) {
      return err.message.slice(UNAUTHORIZED_ERROR_PREFIX.length)
    }
    return err.message
  }
  return m.common_something_went_wrong()
}

export const handleError = function (this: (msg: string) => void, err: Error) {
  const errorMessage = extractErrorMessage(err)
  this(errorMessage)
}

export const getInitials = (name: string): string => {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase()
}
