from typing import Any, Dict

from django.conf import settings
from django.contrib import messages
from django.db import connection
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.views.generic import TemplateView

from apps.emails.services import (
    emails_enabled,
    generate_test_email,
    send_email,
    validate_recipient_email,
)
from apps.misc.api import JsonAPIView
from apps.misc.exceptions import DomainError
from apps.misc.mixins import SuperuserRequiredMixin


# -----------------------------------------------------------------------------
# JSON API views (/api/v1/utils/)
# -----------------------------------------------------------------------------


class TestEmailAPIView(JsonAPIView):
    """Send a test email (mirrors backend POST /api/v1/utils/test-email/)."""

    http_method_names = ["post"]
    require_superuser = True

    def post(self, request: HttpRequest) -> JsonResponse:
        email_to = request.GET.get("email_to")
        if not email_to and request.body:
            payload = self.parse_json()
            email_to = payload.get("email_to")
        recipient = validate_recipient_email(email_to)
        email_data = generate_test_email(email_to=recipient)
        send_email(
            email_to=recipient,
            subject=email_data.subject,
            html_content=email_data.html_content,
        )
        return JsonResponse({"message": "Test email sent"}, status=201)


class HealthCheckAPIView(JsonAPIView):
    """Health check endpoint verifying database connectivity."""

    http_method_names = ["get"]
    require_auth = False

    def get(self, request: HttpRequest) -> JsonResponse:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        return JsonResponse(True, safe=False)


# -----------------------------------------------------------------------------
# Web view (/emails/test/)
# -----------------------------------------------------------------------------


class TestEmailView(SuperuserRequiredMixin, TemplateView):
    template_name = "emails/test_email_form.html"

    def get_context_data(self, **kwargs: Any) -> Dict[str, Any]:
        context = super().get_context_data(**kwargs)
        context.setdefault("email_to", self.request.user.email or "")
        context.update(
            {
                "is_enabled": emails_enabled(),
                "email_backend": getattr(settings, "EMAIL_BACKEND", ""),
                "smtp_host": getattr(settings, "SMTP_HOST", ""),
                "smtp_port": getattr(settings, "SMTP_PORT", 587),
                "from_email": (
                    getattr(settings, "EMAILS_FROM_EMAIL", "")
                    or getattr(settings, "DEFAULT_FROM_EMAIL", "")
                ),
                "from_name": getattr(settings, "EMAILS_FROM_NAME", ""),
            }
        )
        return context

    def post(self, request: HttpRequest) -> HttpResponse:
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
        return self.render_to_response(self.get_context_data(email_to=email_to))
