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
}

let cachedTransporter: Transporter | undefined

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
  }
}

export async function sendTestEmail(emailTo: string): Promise<void> {
  const emailData = await generateTestEmail(emailTo)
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
  const emailData = await generateResetPasswordEmail({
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
  const emailData = await generateNewAccountEmail({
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
  const subject = `${env.PROJECT_NAME} - Verify your email`
  const htmlContent = `
    <div style="font-family: sans-serif; line-height: 1.6; color: #334155;">
      <h2>Verify your email</h2>
      <p>Hi ${emailTo},</p>
      <p>Please verify your email address for ${env.PROJECT_NAME} by clicking the link below:</p>
      <p><a href="${verificationUrl}">Verify email</a></p>
      <p>Or copy and paste this URL: ${verificationUrl}</p>
    </div>
  `.trim()

  await sendEmail({
    emailTo,
    subject,
    htmlContent,
  })
}
