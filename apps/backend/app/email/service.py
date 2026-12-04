import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import emails
from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.core.config import settings
from app.core.exceptions import ConfigurationError

logger = logging.getLogger(__name__)
EMAIL_TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "email-templates"

_jinja_env = Environment(
    loader=FileSystemLoader(EMAIL_TEMPLATES_DIR),
    autoescape=select_autoescape(["html", "xml"]),
)


@dataclass
class EmailData:
    """Rendered email subject and HTML body."""

    html_content: str
    subject: str


def render_email_template(*, template_name: str, context: dict[str, Any]) -> str:
    """Render an auto-escaped HTML email template."""
    template = _jinja_env.get_template(template_name)
    return template.render(context)


def send_email(*, email_to: str, subject: str = "", html_content: str = "") -> None:
    """Send an HTML email via SMTP."""
    if not settings.emails_enabled or not settings.EMAILS_FROM_EMAIL:
        raise ConfigurationError("No provided configuration for email variables")
    message = emails.message.Message(
        subject=subject,
        html=html_content,
        mail_from=(settings.EMAILS_FROM_NAME, settings.EMAILS_FROM_EMAIL),
    )
    smtp_options: dict[str, Any] = {
        "host": settings.SMTP_HOST,
        "port": settings.SMTP_PORT,
    }
    if settings.SMTP_TLS:
        smtp_options["tls"] = True
    elif settings.SMTP_SSL:
        smtp_options["ssl"] = True
    if settings.SMTP_USER:
        smtp_options["user"] = settings.SMTP_USER
    if settings.SMTP_PASSWORD:
        smtp_options["password"] = settings.SMTP_PASSWORD
    response = message.send(to=email_to, smtp=smtp_options)
    logger.info(f"send email result: {response}")


def generate_test_email(email_to: str) -> EmailData:
    """Build a test email."""
    return EmailData(
        subject=f"{settings.PROJECT_NAME} - Test email",
        html_content=render_email_template(
            template_name="test_email.html",
            context={"project_name": settings.PROJECT_NAME, "email": email_to},
        ),
    )


def generate_reset_password_email(email_to: str, email: str, token: str) -> EmailData:
    """Build a password recovery email."""
    link = f"{settings.FRONTEND_HOST}/reset-password?token={token}"
    return EmailData(
        subject=f"{settings.PROJECT_NAME} - Password recovery for user {email}",
        html_content=render_email_template(
            template_name="reset_password.html",
            context={
                "project_name": settings.PROJECT_NAME,
                "username": email,
                "email": email_to,
                "valid_hours": settings.EMAIL_RESET_TOKEN_EXPIRE_HOURS,
                "link": link,
            },
        ),
    )


def generate_new_account_email(
    email_to: str, username: str, password: str
) -> EmailData:
    """Build a welcome email for a newly created account."""
    return EmailData(
        subject=f"{settings.PROJECT_NAME} - New account for user {username}",
        html_content=render_email_template(
            template_name="new_account.html",
            context={
                "project_name": settings.PROJECT_NAME,
                "username": username,
                "password": password,
                "email": email_to,
                "link": settings.FRONTEND_HOST,
            },
        ),
    )
