from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Seed a superuser configured via DJANGO_SUPERUSER_EMAIL and DJANGO_SUPERUSER_PASSWORD env vars."

    def add_arguments(self, parser):
        parser.add_argument(
            "--update-password",
            action="store_true",
            help="Update the password if the superuser already exists.",
        )

    def handle(self, *args, **options):
        email = (settings.DJANGO_SUPERUSER_EMAIL or "").strip()
        password = settings.DJANGO_SUPERUSER_PASSWORD or ""

        if not email or not password:
            raise CommandError(
                "DJANGO_SUPERUSER_EMAIL and DJANGO_SUPERUSER_PASSWORD must be set in .env or environment."
            )

        User = get_user_model()
        existing = User.objects.filter(email__iexact=email).first()

        if existing:
            changed = False
            if not existing.is_staff:
                existing.is_staff = True
                changed = True
            if not existing.is_superuser:
                existing.is_superuser = True
                changed = True
            if not existing.is_active:
                existing.is_active = True
                changed = True
            if options["update_password"]:
                existing.set_password(password)
                changed = True
            if changed:
                existing.save()
                self.stdout.write(
                    self.style.SUCCESS(f"Updated existing superuser: {existing.email}")
                )
            else:
                self.stdout.write(
                    self.style.WARNING(f"Superuser already exists: {existing.email}")
                )
            return

        user = User.objects.create_superuser(email=email, password=password)
        self.stdout.write(self.style.SUCCESS(f"Created superuser: {user.email}"))
