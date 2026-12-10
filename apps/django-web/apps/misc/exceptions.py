class DomainError(Exception):
    """Base domain error mapped to an HTTP status code."""

    status_code = 400

    def __init__(self, detail: str, status_code: int = None) -> None:
        super().__init__(detail)
        self.detail = detail
        if status_code is not None:
            self.status_code = status_code


class BadRequestError(DomainError):
    status_code = 400


class ForbiddenError(DomainError):
    status_code = 403


class NotFoundError(DomainError):
    status_code = 404


class ConflictError(DomainError):
    status_code = 409


class PayloadTooLargeError(DomainError):
    status_code = 413


class ConfigurationError(DomainError):
    status_code = 500
