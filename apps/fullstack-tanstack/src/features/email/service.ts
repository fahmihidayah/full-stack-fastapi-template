import { render } from "@react-email/components"
import NewAccount from "emails/new-account"
import ResetPassword from "emails/reset-password"
import TestEmail from "emails/test-email"
import nodemailer, { type Transporter } from "nodemailer"
import { createElement } from "react"
import { env } from "@/env"

export interface EmailData {
  subject: string
  htmlContent: string
  textContent: string
}

let cachedTransporter: Transporter | undefined

export function isEmailConfigured(): boolean {
  return Boolean(env.SMTP_HOST && env.EMAILS_FROM_EMAIL)
}

export function resetEmailTransporter(): void {
  cachedTransporter = undefined
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@")
  if (!local || !domain) return "***"
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2)
  return `${visible}***@${domain}`
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
}

function getTransporter(): Transporter {
  if (cachedTransporter) {
    return cachedTransporter
  }
  if (!env.SMTP_HOST) {
    throw new Error("SMTP_HOST is not configured")
  }

  cachedTransporter = nodemailer.createTransport({
    pool: true,
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SSL,
    requireTLS: env.SMTP_TLS && !env.SMTP_SSL,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    disableFileAccess: true,
    disableUrlAccess: true,
    ...(env.SMTP_USER && env.SMTP_PASSWORD
      ? {
          auth: {
            user: env.SMTP_USER,
            pass: env.SMTP_PASSWORD,
          },
        }
      : {}),
  })

  return cachedTransporter
}

export async function sendEmail({
  emailTo,
  subject,
  htmlContent,
  textContent,
}: {
  emailTo: string
  subject: string
  htmlContent: string
  textContent?: string
}): Promise<void> {
  if (!isEmailConfigured() || !env.EMAILS_FROM_EMAIL) {
    throw new Error("No provided configuration for email variables")
  }

  const fromName = env.EMAILS_FROM_NAME || env.PROJECT_NAME
  const transporter = getTransporter()

  await transporter.sendMail({
    from: {
      name: fromName,
      address: env.EMAILS_FROM_EMAIL,
    },
    to: emailTo,
    subject,
    html: htmlContent,
    text: textContent ?? htmlToPlainText(htmlContent),
  })
}

export async function generateTestEmail(emailTo: string): Promise<EmailData> {
  const htmlContent = await render(
    createElement(TestEmail, {
      project_name: env.PROJECT_NAME,
      email: emailTo,
    }),
  )
  return {
    subject: `${env.PROJECT_NAME} - Test email`,
    htmlContent,
    textContent: htmlToPlainText(htmlContent),
  }
}

export async function generateResetPasswordEmail({
  email,
  resetUrl,
}: {
  email: string
  resetUrl: string
}): Promise<EmailData> {
  const htmlContent = await render(
    createElement(ResetPassword, {
      project_name: env.PROJECT_NAME,
      username: email,
      link: resetUrl,
      valid_hours: String(env.EMAIL_RESET_TOKEN_EXPIRE_HOURS),
    }),
  )
  return {
    subject: `${env.PROJECT_NAME} - Password recovery for user ${email}`,
    htmlContent,
    textContent: htmlToPlainText(htmlContent),
  }
}

export async function generateNewAccountEmail({
  username,
  password,
}: {
  username: string
  password: string
}): Promise<EmailData> {
  const htmlContent = await render(
    createElement(NewAccount, {
      project_name: env.PROJECT_NAME,
      username,
      password,
      link: env.BETTER_AUTH_URL,
    }),
  )
  return {
    subject: `${env.PROJECT_NAME} - New account for user ${username}`,
    htmlContent,
    textContent: htmlToPlainText(htmlContent),
  }
}

export function generateVerificationEmail({
  emailTo,
  verificationUrl,
}: {
  emailTo: string
  verificationUrl: string
}): EmailData {
  const safeEmail = escapeHtml(emailTo)
  const safeProject = escapeHtml(env.PROJECT_NAME)
  const safeUrl = escapeHtml(verificationUrl)

  const subject = `${env.PROJECT_NAME} - Verify your email`
  const htmlContent = `
    <div style="font-family: sans-serif; line-height: 1.6; color: #334155;">
      <h2>Verify your email</h2>
      <p>Hi ${safeEmail},</p>
      <p>Please verify your email address for ${safeProject} by clicking the link below:</p>
      <p><a href="${safeUrl}">Verify email</a></p>
      <p>Or copy and paste this URL: ${safeUrl}</p>
    </div>
  `.trim()

  const textContent = [
    "Verify your email",
    "",
    `Hi ${emailTo},`,
    `Please verify your email address for ${env.PROJECT_NAME} by visiting:`,
    verificationUrl,
  ].join("\n")

  return {
    subject,
    htmlContent,
    textContent,
  }
}

export async function sendTestEmail(emailTo: string): Promise<void> {
  const emailData = await generateTestEmail(emailTo)
  await sendEmail({
    emailTo,
    subject: emailData.subject,
    htmlContent: emailData.htmlContent,
    textContent: emailData.textContent,
  })
}

export async function sendResetPasswordEmail({
  emailTo,
  resetUrl,
}: {
  emailTo: string
  resetUrl: string
}): Promise<void> {
  const emailData = await generateResetPasswordEmail({
    email: emailTo,
    resetUrl,
  })
  await sendEmail({
    emailTo,
    subject: emailData.subject,
    htmlContent: emailData.htmlContent,
    textContent: emailData.textContent,
  })
}

export async function sendNewAccountEmail({
  emailTo,
  username,
  password,
}: {
  emailTo: string
  username: string
  password: string
}): Promise<void> {
  const emailData = await generateNewAccountEmail({
    username,
    password,
  })
  await sendEmail({
    emailTo,
    subject: emailData.subject,
    htmlContent: emailData.htmlContent,
    textContent: emailData.textContent,
  })
}

export async function sendVerificationEmail({
  emailTo,
  verificationUrl,
}: {
  emailTo: string
  verificationUrl: string
}): Promise<void> {
  const emailData = generateVerificationEmail({ emailTo, verificationUrl })
  await sendEmail({
    emailTo,
    subject: emailData.subject,
    htmlContent: emailData.htmlContent,
    textContent: emailData.textContent,
  })
}
