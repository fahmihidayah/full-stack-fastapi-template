import warnings
from pathlib import Path
from typing import Literal, Self

from pydantic import (
    EmailStr,
    HttpUrl,
    PostgresDsn,
    computed_field,
    field_validator,
    model_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict

APP_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
ROOT_ENV_FILE = Path(__file__).resolve().parents[4] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # Prefer app-local .env over top-level .env regardless of working directory
        env_file=(ROOT_ENV_FILE, APP_ENV_FILE),
        env_ignore_empty=True,
        extra="ignore",
    )
    BACKEND_PORT: int = 8000
    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str
    # 60 minutes * 24 hours * 8 days = 8 days
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 8
    FRONTEND_HOST: str = "http://localhost:5173"
    FASTAPI_ENV: Literal["development", "staging", "production"] | None = None

    PROJECT_NAME: str
    SENTRY_DSN: HttpUrl | None = None
    DATABASE_URL: PostgresDsn

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def _use_psycopg_driver(cls, value: str | PostgresDsn) -> str:
        database_url = str(value)
        for scheme in ("postgres://", "postgresql://"):
            if database_url.startswith(scheme):
                return database_url.replace(scheme, "postgresql+psycopg://", 1)
        return database_url

    SMTP_TLS: bool = True
    SMTP_SSL: bool = False
    SMTP_PORT: int = 587
    SMTP_HOST: str | None = None
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    EMAILS_FROM_EMAIL: EmailStr | None = None
    EMAILS_FROM_NAME: str | None = None

    @model_validator(mode="after")
    def _set_default_emails_from(self) -> Self:
        if not self.EMAILS_FROM_NAME:
            self.EMAILS_FROM_NAME = self.PROJECT_NAME
        return self

    EMAIL_RESET_TOKEN_EXPIRE_HOURS: int = 48

    @computed_field  # type: ignore[prop-decorator]
    @property
    def emails_enabled(self) -> bool:
        return bool(self.SMTP_HOST and self.EMAILS_FROM_EMAIL)

    EMAIL_TEST_USER: EmailStr = "test@example.com"
    FIRST_SUPERUSER: EmailStr
    FIRST_SUPERUSER_PASSWORD: str

    # Media storage
    MEDIA_STORAGE_BACKEND: Literal["local", "s3"] = "local"
    MEDIA_LOCAL_DIR: str = "uploads"
    MEDIA_LOCAL_BASE_URL: str | None = None
    MEDIA_S3_BUCKET: str | None = None
    MEDIA_S3_REGION: str = "us-east-1"
    MEDIA_S3_ENDPOINT_URL: str | None = None
    MEDIA_S3_ACCESS_KEY_ID: str | None = None
    MEDIA_S3_SECRET_ACCESS_KEY: str | None = None
    MEDIA_S3_PUBLIC_URL: str | None = None
    MEDIA_S3_PRESIGNED_URL_EXPIRE_SECONDS: int = 3600
    MEDIA_MAX_FILE_SIZE_MB: int = 20
    MEDIA_WEBP_QUALITY: int = 80
    MEDIA_AUTO_CONVERT_IMAGES_TO_WEBP: bool = False

    @model_validator(mode="after")
    def _validate_media_storage(self) -> Self:
        if self.MEDIA_STORAGE_BACKEND == "s3" and not self.MEDIA_S3_BUCKET:
            raise ValueError(
                'MEDIA_S3_BUCKET must be set when MEDIA_STORAGE_BACKEND is "s3".'
            )
        if not 1 <= self.MEDIA_WEBP_QUALITY <= 100:
            raise ValueError("MEDIA_WEBP_QUALITY must be between 1 and 100.")
        if self.MEDIA_MAX_FILE_SIZE_MB <= 0:
            raise ValueError("MEDIA_MAX_FILE_SIZE_MB must be greater than 0.")
        return self

    def _check_default_secret(self, var_name: str, value: str | None) -> None:
        if value == "changethis":
            message = (
                f'The value of {var_name} is "changethis", '
                "for security, please change it, at least for deployments."
            )
            if self.FASTAPI_ENV == "development":
                warnings.warn(message, stacklevel=1)
            else:
                raise ValueError(message)

    @model_validator(mode="after")
    def _enforce_non_default_secrets(self) -> Self:
        self._check_default_secret("SECRET_KEY", self.SECRET_KEY)
        for host in self.DATABASE_URL.hosts():
            self._check_default_secret("DATABASE_URL password", host["password"])
        self._check_default_secret(
            "FIRST_SUPERUSER_PASSWORD", self.FIRST_SUPERUSER_PASSWORD
        )

        return self


settings = Settings()  # type: ignore # ty: ignore[unused-ignore-comment]
