from django.conf import settings
from django.contrib import messages
from django.contrib.auth.decorators import login_required, user_passes_test
from django.db import connection
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import render
from django.views.decorators.csrf import csrf_exempt

from apps.emails.services import (
    emails_enabled,
    generate_test_email,
    send_email,
    validate_recipient_email,
)
from apps.misc.api import api_view, parse_json_body
from apps.misc.exceptions import DomainError


# -----------------------------------------------------------------------------
# JSON API views (/api/v1/utils/)
# -----------------------------------------------------------------------------


@csrf_exempt
@api_view(methods=("POST",), require_auth=True, require_superuser=True)
def api_test_email(request: HttpRequest) -> JsonResponse:
    """Send a test email (mirrors backend POST /api/v1/utils/test-email/)."""
    email_to = request.GET.get("email_to")
    if not email_to and request.body:
        payload = parse_json_body(request)
        email_to = payload.get("email_to")
    recipient = validate_recipient_email(email_to)
    email_data = generate_test_email(email_to=recipient)
    send_email(
        email_to=recipient,
        subject=email_data.subject,
        html_content=email_data.html_content,
    )
    return JsonResponse({"message": "Test email sent"}, status=201)


@csrf_exempt
@api_view(methods=("GET",), require_auth=False)
def api_health_check(request: HttpRequest) -> JsonResponse:
    """Health check endpoint verifying database connectivity."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
        cursor.fetchone()
    return JsonResponse(True, safe=False)


# -----------------------------------------------------------------------------
# Web view (/emails/test/)
# -----------------------------------------------------------------------------


@login_required
@user_passes_test(lambda u: u.is_superuser)
def test_email_view(request: HttpRequest) -> HttpResponse:
    email_to = request.user.email or ""
    if request.method == "POST":
        email_to = request.POST.get("email_to", "").strip()
        try:
            recipient = validate_recipient_email(email_to)
            email_data = generate_test_email(email_to=recipient)
            send_email(
                email_to=recipient,
                subject=email_data.subject,
                html_content=email_data.html_content,
            )
            messages.success(request, f"Test email sent to {recipient}.")
        except DomainError as exc:
            messages.error(request, exc.detail)
        except Exception as exc:
            messages.error(request, f"Failed to send test email: {exc}")

    return render(
        request,
        "emails/test_email_form.html",
        {
            "email_to": email_to,
            "is_enabled": emails_enabled(),
            "email_backend": getattr(settings, "EMAIL_BACKEND", ""),
            "smtp_host": getattr(settings, "SMTP_HOST", ""),
            "smtp_port": getattr(settings, "SMTP_PORT", 587),
            "from_email": getattr(settings, "EMAILS_FROM_EMAIL", "")
            or getattr(settings, "DEFAULT_FROM_EMAIL", ""),
            "from_name": getattr(settings, "EMAILS_FROM_NAME", ""),
        },
    )
