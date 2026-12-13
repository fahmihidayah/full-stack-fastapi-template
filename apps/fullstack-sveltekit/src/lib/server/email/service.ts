import nodemailer, { type Transporter } from "nodemailer"
import { env } from "#lib/server/env"
import newAccountHtml from "./templates/new_account.html?raw"
import resetPasswordHtml from "./templates/reset_password.html?raw"
import testEmailHtml from "./templates/test_email.html?raw"

export interface EmailData {
  subject: string
  htmlContent: string
}

let cachedTransporter: Transporter | undefined

const TEMPLATES = {
  new_account: newAccountHtml,
  reset_password: resetPasswordHtml,
  test_email: testEmailHtml,
} as const

function loadTemplate(name: keyof typeof TEMPLATES): string {
  return TEMPLATES[name]
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

export function renderEmailTemplate(
  templateName: "new_account" | "reset_password" | "test_email",
  variables: Record<string, string>,
): string {
  let html = loadTemplate(templateName)
  for (const [key, rawValue] of Object.entries(variables)) {
    const safe = escapeHtml(rawValue)
    html = html.replaceAll(`{{ ${key} }}`, safe).replaceAll(`{{${key}}}`, safe)
  }
  return html
}

export function isEmailConfigured(): boolean {
  return Boolean(env.SMTP_HOST && env.EMAILS_FROM_EMAIL)
}

export function resetEmailTransporter(): void {
  cachedTransporter = undefined
}

function getTransporter(): Transporter {
  if (cachedTransporter) {
    return cachedTransporter
  }
  if (!env.SMTP_HOST) {
    throw new Error("SMTP_HOST is not configured")
  }

  cachedTransporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SSL,
    requireTLS: env.SMTP_TLS && !env.SMTP_SSL,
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
}: {
  emailTo: string
  subject: string
  htmlContent: string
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
  })
}

export function generateTestEmail(emailTo: string): EmailData {
  const htmlContent = renderEmailTemplate("test_email", {
    project_name: env.PROJECT_NAME,
    email: emailTo,
  })
  return {
    subject: `${env.PROJECT_NAME} - Test email`,
    htmlContent,
  }
}

export function generateResetPasswordEmail({
  email,
  resetUrl,
}: {
  email: string
  resetUrl: string
}): EmailData {
  const htmlContent = renderEmailTemplate("reset_password", {
    project_name: env.PROJECT_NAME,
    username: email,
    link: resetUrl,
    valid_hours: String(env.EMAIL_RESET_TOKEN_EXPIRE_HOURS),
  })
  return {
    subject: `${env.PROJECT_NAME} - Password recovery for user ${email}`,
    htmlContent,
  }
}

export function generateNewAccountEmail({
  username,
  password,
}: {
  username: string
  password: string
}): EmailData {
  const htmlContent = renderEmailTemplate("new_account", {
    project_name: env.PROJECT_NAME,
    username,
    password,
    link: env.BETTER_AUTH_URL,
  })
  return {
    subject: `${env.PROJECT_NAME} - New account for user ${username}`,
    htmlContent,
  }
}

export async function sendTestEmail(emailTo: string): Promise<void> {
  const emailData = generateTestEmail(emailTo)
  await sendEmail({
    emailTo,
    subject: emailData.subject,
    htmlContent: emailData.htmlContent,
  })
}

export async function sendResetPasswordEmail({
  emailTo,
  resetUrl,
}: {
  emailTo: string
  resetUrl: string
}): Promise<void> {
  const emailData = generateResetPasswordEmail({
    email: emailTo,
    resetUrl,
  })
  await sendEmail({
    emailTo,
    subject: emailData.subject,
    htmlContent: emailData.htmlContent,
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
  const emailData = generateNewAccountEmail({
    username,
    password,
  })
  await sendEmail({
    emailTo,
    subject: emailData.subject,
    htmlContent: emailData.htmlContent,
  })
}

export async function sendVerificationEmail({
  emailTo,
  verificationUrl,
}: {
  emailTo: string
  verificationUrl: string
}): Promise<void> {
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

  await sendEmail({
    emailTo,
    subject,
    htmlContent,
  })
}
