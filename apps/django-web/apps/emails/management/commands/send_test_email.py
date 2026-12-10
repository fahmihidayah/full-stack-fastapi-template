from django.core.management.base import BaseCommand, CommandError

from apps.emails.services import (
    generate_test_email,
    send_email,
    validate_recipient_email,
)
from apps.misc.exceptions import DomainError


class Command(BaseCommand):
    help = "Send a test email to the specified recipient using configured email settings."

    def add_arguments(self, parser):
        parser.add_argument("email_to", type=str, help="Recipient email address")

    def handle(self, *args, **options):
        try:
            recipient = validate_recipient_email(options["email_to"])
            email_data = generate_test_email(email_to=recipient)
            send_email(
                email_to=recipient,
                subject=email_data.subject,
                html_content=email_data.html_content,
            )
        except DomainError as exc:
            raise CommandError(exc.detail)
        self.stdout.write(self.style.SUCCESS(f"Test email sent to {recipient}"))
