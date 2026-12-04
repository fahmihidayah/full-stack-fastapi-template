class AppError(Exception):
    """Base application/domain exception mapped to an HTTP error response."""

    status_code: int = 500
    headers: dict[str, str] | None = None

    def __init__(
        self,
        detail: str,
        *,
        status_code: int | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.detail = detail
        if status_code is not None:
            self.status_code = status_code
        if headers is not None:
            self.headers = headers


class BadRequestError(AppError):
    """Raised when a client request fails domain validation."""

    status_code = 400


class UnauthorizedError(AppError):
    """Raised when authentication fails."""

    status_code = 401
    headers = {"WWW-Authenticate": "Bearer"}


class ForbiddenError(AppError):
    """Raised when an authenticated user lacks required permissions."""

    status_code = 403


class NotFoundError(AppError):
    """Raised when a requested resource does not exist."""

    status_code = 404


class ConflictError(AppError):
    """Raised when an operation conflicts with existing state."""

    status_code = 409


class PayloadTooLargeError(AppError):
    """Raised when an uploaded payload exceeds the configured size limit."""

    status_code = 413


class ConfigurationError(AppError):
    """Raised when required server configuration is missing or invalid."""

    status_code = 500
