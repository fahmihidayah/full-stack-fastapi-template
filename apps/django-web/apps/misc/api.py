import json
from functools import wraps
from typing import Any, Callable, Dict, Tuple

from django.http import HttpRequest, HttpResponse, JsonResponse
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt

from apps.misc.exceptions import BadRequestError, DomainError

DEFAULT_LIMIT = 100
MAX_LIMIT = 1000


def parse_json_body(request: HttpRequest) -> Dict[str, Any]:
    """Decode a JSON object from the request body."""
    if not request.body:
        return {}
    try:
        payload = json.loads(request.body.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        raise BadRequestError("Invalid JSON request body")
    if not isinstance(payload, dict):
        raise BadRequestError("Request body must be a JSON object")
    return payload


def parse_pagination(request: HttpRequest) -> Tuple[int, int]:
    """Parse skip and limit query parameters with bounds matching backend."""
    raw_skip = request.GET.get("skip", "0")
    raw_limit = request.GET.get("limit", str(DEFAULT_LIMIT))
    try:
        skip = int(raw_skip)
        limit = int(raw_limit)
    except (TypeError, ValueError):
        raise BadRequestError("Pagination parameters skip and limit must be integers")
    if skip < 0:
        raise BadRequestError("skip must be greater than or equal to 0")
    if limit < 1 or limit > MAX_LIMIT:
        raise BadRequestError(f"limit must be between 1 and {MAX_LIMIT}")
    return skip, limit


def api_view(
    *,
    methods: Tuple[str, ...],
    require_auth: bool = True,
    require_superuser: bool = False,
) -> Callable:
    """Wrap a Django view with auth, HTTP method checks, and DomainError JSON handling."""

    def decorator(func: Callable) -> Callable:
        @wraps(func)
        def wrapper(request: HttpRequest, *args: Any, **kwargs: Any) -> Any:
            if request.method not in methods:
                return JsonResponse(
                    {"detail": f"Method '{request.method}' not allowed"},
                    status=405,
                )
            if require_auth or require_superuser:
                if not request.user.is_authenticated:
                    return JsonResponse(
                        {"detail": "Authentication credentials were not provided."},
                        status=401,
                    )
            if require_superuser and not request.user.is_superuser:
                return JsonResponse(
                    {"detail": "The user doesn't have enough privileges"},
                    status=403,
                )
            try:
                return func(request, *args, **kwargs)
            except DomainError as exc:
                return JsonResponse({"detail": exc.detail}, status=exc.status_code)

        return wrapper

    return decorator


@method_decorator(csrf_exempt, name="dispatch")
class JsonAPIView(View):
    """Base CBV for JSON API endpoints with auth, method, and DomainError handling."""

    require_auth: bool = True
    require_superuser: bool = False
    public_methods: Tuple[str, ...] = ()
    superuser_methods: Tuple[str, ...] = ()

    def http_method_not_allowed(
        self, request: HttpRequest, *args: Any, **kwargs: Any
    ) -> JsonResponse:
        return JsonResponse(
            {"detail": f"Method '{request.method}' not allowed"},
            status=405,
        )

    def _method_requires_superuser(self, method: str) -> bool:
        return self.require_superuser or method in self.superuser_methods

    def _method_requires_auth(self, method: str) -> bool:
        if self._method_requires_superuser(method):
            return True
        return self.require_auth and method not in self.public_methods

    def dispatch(
        self, request: HttpRequest, *args: Any, **kwargs: Any
    ) -> HttpResponse:
        if request.method.lower() not in self.http_method_names:
            return self.http_method_not_allowed(request, *args, **kwargs)

        if self._method_requires_auth(request.method):
            if not request.user.is_authenticated:
                return JsonResponse(
                    {"detail": "Authentication credentials were not provided."},
                    status=401,
                )

        if self._method_requires_superuser(request.method):
            if not request.user.is_superuser:
                return JsonResponse(
                    {"detail": "The user doesn't have enough privileges"},
                    status=403,
                )

        try:
            return super().dispatch(request, *args, **kwargs)
        except DomainError as exc:
            return JsonResponse({"detail": exc.detail}, status=exc.status_code)

    def parse_json(self) -> Dict[str, Any]:
        return parse_json_body(self.request)

    def parse_pagination(self) -> Tuple[int, int]:
        return parse_pagination(self.request)
