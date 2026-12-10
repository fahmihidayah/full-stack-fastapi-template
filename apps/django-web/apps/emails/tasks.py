from celery import task

from apps.emails.services import send_email


@task
def send_email_task(email_to: str, subject: str, html_content: str) -> int:
    """Celery task to send an HTML email asynchronously."""
    return send_email(
        email_to=email_to,
        subject=subject,
        html_content=html_content,
    )
