import logging
from dataclasses import dataclass
from email.utils import formataddr
from typing import Any, Dict, Optional

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.core.validators import validate_email as django_validate_email
from django.core.exceptions import ValidationError
from django.template.loader import render_to_string
from django.utils.html import strip_tags

from apps.misc.exceptions import BadRequestError, ConfigurationError

logger = logging.getLogger(__name__)


@dataclass
class EmailData:
    """Rendered email subject and HTML body."""

    html_content: str
    subject: str


def validate_recipient_email(email_to: Any) -> str:
    """Validate and return a clean recipient email address."""
    if not isinstance(email_to, str) or not email_to.strip():
        raise BadRequestError("A valid recipient email address is required")
    cleaned = email_to.strip()
    try:
        django_validate_email(cleaned)
    except ValidationError:
        raise BadRequestError("Invalid email address")
    return cleaned


def _get_from_email() -> str:
    return (
        getattr(settings, "EMAILS_FROM_EMAIL", "")
        or getattr(settings, "DEFAULT_FROM_EMAIL", "")
        or ""
    ).strip()


def _get_from_name() -> str:
    return (
        getattr(settings, "EMAILS_FROM_NAME", "")
        or getattr(settings, "PROJECT_NAME", "Django Web")
        or ""
    ).strip()


def _is_smtp_backend() -> bool:
    backend = getattr(settings, "EMAIL_BACKEND", "")
    return backend.endswith(".smtp.EmailBackend")


def emails_enabled() -> bool:
    """Return True if email delivery is configured for the active backend."""
    from_email = _get_from_email()
    if _is_smtp_backend():
        smtp_host = getattr(settings, "SMTP_HOST", "") or getattr(settings, "EMAIL_HOST", "")
        return bool(smtp_host and from_email)
    return bool(from_email)


def render_email_template(*, template_name: str, context: Dict[str, Any]) -> str:
    """Render an auto-escaped HTML email template from templates/emails/."""
    return render_to_string(f"emails/{template_name}", context)


def send_email(
    *,
    email_to: str,
    subject: str = "",
    html_content: str = "",
    text_content: Optional[str] = None,
) -> int:
    """Send an HTML email (with plain-text fallback) via Django's configured email backend."""
    recipient = validate_recipient_email(email_to)
    if not emails_enabled():
        raise ConfigurationError("No provided configuration for email variables")

    from_email = _get_from_email()
    from_name = _get_from_name()
    formatted_from = formataddr((from_name, from_email)) if from_name else from_email

    plain_body = text_content if text_content is not None else strip_tags(html_content)
    message = EmailMultiAlternatives(
        subject=subject,
        body=plain_body,
        from_email=formatted_from,
        to=[recipient],
    )
    if html_content:
        message.attach_alternative(html_content, "text/html")

    sent_count = message.send(fail_silently=False)
    logger.info("send email result: recipient=%s sent=%s", recipient, sent_count)
    return sent_count


def generate_test_email(email_to: str) -> EmailData:
    """Build a test email matching backend's test_email template."""
    project_name = getattr(settings, "PROJECT_NAME", "Django Web")
    return EmailData(
        subject=f"{project_name} - Test email",
        html_content=render_email_template(
            template_name="test_email.html",
            context={"project_name": project_name, "email": email_to},
        ),
    )


def generate_reset_password_email(email_to: str, email: str, token: str) -> EmailData:
    """Build a password recovery email matching backend's reset_password template."""
    project_name = getattr(settings, "PROJECT_NAME", "Django Web")
    frontend_host = getattr(settings, "FRONTEND_HOST", "http://localhost:8001").rstrip("/")
    valid_hours = getattr(settings, "EMAIL_RESET_TOKEN_EXPIRE_HOURS", 48)
    link = f"{frontend_host}/reset-password?token={token}"
    return EmailData(
        subject=f"{project_name} - Password recovery for user {email}",
        html_content=render_email_template(
            template_name="reset_password.html",
            context={
                "project_name": project_name,
                "username": email,
                "email": email_to,
                "valid_hours": valid_hours,
                "link": link,
            },
        ),
    )


def generate_new_account_email(
    email_to: str, username: str, password: str
) -> EmailData:
    """Build a welcome email for a newly created account."""
    project_name = getattr(settings, "PROJECT_NAME", "Django Web")
    frontend_host = getattr(settings, "FRONTEND_HOST", "http://localhost:8001")
    return EmailData(
        subject=f"{project_name} - New account for user {username}",
        html_content=render_email_template(
            template_name="new_account.html",
            context={
                "project_name": project_name,
                "username": username,
                "password": password,
                "email": email_to,
                "link": frontend_host,
            },
        ),
    )
