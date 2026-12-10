# This is a temporary workaround till Poetry supports scripts, see
# https://github.com/sdispater/poetry/issues/241.
import os
from subprocess import check_call


def server(*args) -> None:
    port = os.environ.get("DJANGO_PORT") or os.environ.get("PORT") or "8001"
    check_call(["python", "manage.py", "runserver_plus", f"0.0.0.0:{port}"])


def tests() -> None:
    check_call(["pytest", "tests/"])


def worker() -> None:
    check_call(["python", "manage.py", "celery_autoreload"])


def migrate() -> None:
    check_call(["python", "manage.py", "migrate"])


def makemigrations() -> None:
    check_call(["python", "manage.py", "makemigrations"])


def shell() -> None:
    check_call(["python", "manage.py", "shell_plus"])


def seed_superuser() -> None:
    check_call(["python", "manage.py", "seed_superuser"])
