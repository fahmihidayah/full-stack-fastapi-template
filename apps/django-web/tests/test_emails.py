import json

import pytest
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command

from apps.emails.services import (
    generate_new_account_email,
    generate_reset_password_email,
    generate_test_email,
    send_email,
)
from apps.misc.exceptions import ConfigurationError

User = get_user_model()


def test_email_template_generators(settings):
    settings.PROJECT_NAME = "Demo Platform"
    settings.FRONTEND_HOST = "https://app.example.com"
    settings.EMAIL_RESET_TOKEN_EXPIRE_HOURS = 24

    test_data = generate_test_email("alice@example.com")
    assert test_data.subject == "Demo Platform - Test email"
    assert "alice@example.com" in test_data.html_content

    reset_data = generate_reset_password_email(
        "alice@example.com", "alice@example.com", "tok123"
    )
    assert "Password recovery" in reset_data.subject
    assert "https://app.example.com/reset-password?token=tok123" in reset_data.html_content
    assert "24" in reset_data.html_content

    welcome_data = generate_new_account_email("alice@example.com", "alice", "temp-pass")
    assert "New account" in welcome_data.subject
    assert "temp-pass" in welcome_data.html_content


def test_send_email_locmem_and_missing_config(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.EMAILS_FROM_EMAIL = "noreply@example.com"
    settings.EMAILS_FROM_NAME = "Demo Platform"
    mail.outbox.clear()

    data = generate_test_email("bob@example.com")
    sent = send_email(
        email_to="bob@example.com",
        subject=data.subject,
        html_content=data.html_content,
    )
    assert sent == 1
    assert len(mail.outbox) == 1
    assert mail.outbox[0].to == ["bob@example.com"]
    assert "noreply@example.com" in mail.outbox[0].from_email
    assert len(mail.outbox[0].alternatives) == 1
    assert mail.outbox[0].alternatives[0][1] == "text/html"

    # Missing SMTP config raises ConfigurationError
    settings.EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    settings.SMTP_HOST = ""
    settings.EMAIL_HOST = ""
    with pytest.raises(ConfigurationError):
        send_email(email_to="bob@example.com", subject="Hi", html_content="<p>Hi</p>")


@pytest.mark.django_db
def test_email_api_and_management_command(client, settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.EMAILS_FROM_EMAIL = "noreply@example.com"
    settings.EMAILS_FROM_NAME = "Django Web"
    mail.outbox.clear()

    superuser = User.objects.create_superuser(
        email="admin@example.com", password="secretpassword123"
    )
    regular_user = User.objects.create_user(
        email="user@example.com", password="secretpassword123"
    )

    # Health check is public
    health = client.get("/api/v1/utils/health-check/")
    assert health.status_code == 200
    assert health.json() is True

    # Regular user forbidden from sending test email
    client.force_login(regular_user)
    resp = client.post(
        "/api/v1/utils/test-email/",
        data=json.dumps({"email_to": "target@example.com"}),
        content_type="application/json",
    )
    assert resp.status_code == 403

    # Superuser can send test email via API
    client.force_login(superuser)
    ok = client.post(
        "/api/v1/utils/test-email/?email_to=target@example.com",
    )
    assert ok.status_code == 201
    assert ok.json() == {"message": "Test email sent"}
    assert len(mail.outbox) == 1
    assert mail.outbox[0].to == ["target@example.com"]

    # Superuser web UI
    web_resp = client.post("/emails/test/", data={"email_to": "web@example.com"})
    assert web_resp.status_code == 200
    assert len(mail.outbox) == 2

    # Management command
    call_command("send_test_email", "cli@example.com")
    assert len(mail.outbox) == 3
    assert mail.outbox[2].to == ["cli@example.com"]
