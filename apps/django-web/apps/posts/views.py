from typing import Any, Dict, Optional
from uuid import UUID

from django.contrib import messages
from django.contrib.auth.mixins import LoginRequiredMixin
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import redirect
from django.views import View
from django.views.generic import DetailView, ListView, TemplateView

from apps.categories.models import Category
from apps.misc.api import JsonAPIView
from apps.misc.exceptions import BadRequestError, DomainError
from apps.posts.content import (
    extract_paragraphs,
    extract_text,
    normalize_web_content,
)
from apps.posts.models import PostStatus
from apps.posts.services import (
    PostService,
    _UNSET,
    serialize_post_public,
    serialize_post_summary,
)


def _parse_optional_uuid(raw: Optional[str], field_name: str) -> Optional[UUID]:
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError:
        raise BadRequestError(f"Invalid {field_name}")


def _parse_optional_int(raw: Optional[str], field_name: str) -> Optional[int]:
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        raise BadRequestError(f"Invalid {field_name}")


# -----------------------------------------------------------------------------
# JSON API views (/api/v1/posts/)
# -----------------------------------------------------------------------------


class PostListAPIView(JsonAPIView):
    http_method_names = ["get", "post"]

    def get(self, request: HttpRequest) -> JsonResponse:
        skip, limit = self.parse_pagination()
        category_id = _parse_optional_uuid(request.GET.get("category_id"), "category_id")
        author_id = _parse_optional_int(request.GET.get("author_id"), "author_id")
        status = request.GET.get("status") or None
        search = request.GET.get("q") or None
        if search and len(search) > 255:
            raise BadRequestError("Search query must be at most 255 characters")

        posts, count = PostService.list_posts(
            current_user=request.user,
            category_id=category_id,
            status=status,
            author_id=author_id,
            search=search,
            skip=skip,
            limit=limit,
        )
        return JsonResponse(
            {
                "data": [serialize_post_summary(p) for p in posts],
                "count": count,
            }
        )

    def post(self, request: HttpRequest) -> JsonResponse:
        payload = self.parse_json()
        post = PostService.create_post(
            title=payload.get("title"),
            content=payload.get("content"),
            status=payload.get("status", PostStatus.DRAFT),
            category_id=payload.get("category_id"),
            current_user=request.user,
        )
        return JsonResponse(serialize_post_public(post), status=200)


class PostDetailAPIView(JsonAPIView):
    http_method_names = ["get", "put", "delete"]

    def get(self, request: HttpRequest, post_id: UUID) -> JsonResponse:
        post = PostService.get_post(post_id=post_id, current_user=request.user)
        return JsonResponse(serialize_post_public(post))

    def put(self, request: HttpRequest, post_id: UUID) -> JsonResponse:
        payload = self.parse_json()
        post = PostService.update_post(
            post_id=post_id,
            current_user=request.user,
            title=payload.get("title", _UNSET),
            content=payload.get("content", _UNSET),
            status=payload.get("status", _UNSET),
            category_id=payload.get("category_id", _UNSET),
        )
        return JsonResponse(serialize_post_public(post))

    def delete(self, request: HttpRequest, post_id: UUID) -> JsonResponse:
        PostService.delete_post(post_id=post_id, current_user=request.user)
        return JsonResponse({"message": "Post deleted successfully"})


# -----------------------------------------------------------------------------
# Web views (/posts/)
# -----------------------------------------------------------------------------


class PostListView(LoginRequiredMixin, ListView):
    template_name = "posts/list.html"
    context_object_name = "posts"

    def get_queryset(self):
        self.selected_category = self.request.GET.get("category", "")
        self.selected_status = self.request.GET.get("status", "")
        self.query = self.request.GET.get("q", "").strip()

        category_uuid = None
        if self.selected_category:
            try:
                category_uuid = UUID(self.selected_category)
            except ValueError:
                self.selected_category = ""

        valid_status = (
            self.selected_status
            if self.selected_status in (PostStatus.DRAFT, PostStatus.PUBLISHED)
            else None
        )
        posts, self.total_count = PostService.list_posts(
            current_user=self.request.user,
            category_id=category_uuid,
            status=valid_status,
            search=self.query or None,
        )
        return posts

    def get_context_data(self, **kwargs: Any) -> Dict[str, Any]:
        context = super().get_context_data(**kwargs)
        context.update(
            {
                "count": self.total_count,
                "categories": list(Category.objects.all().order_by("name")),
                "selected_category": self.selected_category,
                "selected_status": self.selected_status,
                "query": self.query,
                "statuses": PostStatus.choices,
            }
        )
        return context


class PostDetailView(LoginRequiredMixin, DetailView):
    template_name = "posts/detail.html"
    context_object_name = "post"

    def get(
        self, request: HttpRequest, *args: Any, **kwargs: Any
    ) -> HttpResponse:
        try:
            self.object = PostService.get_post(
                post_id=kwargs["post_id"],
                current_user=request.user,
            )
        except DomainError as exc:
            messages.error(request, exc.detail)
            return redirect("posts:list")
        context = self.get_context_data(object=self.object)
        return self.render_to_response(context)

    def get_context_data(self, **kwargs: Any) -> Dict[str, Any]:
        context = super().get_context_data(**kwargs)
        context["paragraphs"] = extract_paragraphs(self.object.content)
        context["can_manage"] = PostService.can_manage(self.object, self.request.user)
        return context


class PostCreateView(LoginRequiredMixin, TemplateView):
    template_name = "posts/form.html"

    def get_context_data(self, **kwargs: Any) -> Dict[str, Any]:
        context = super().get_context_data(**kwargs)
        context.setdefault(
            "form_data",
            {
                "title": "",
                "content": "",
                "status": PostStatus.DRAFT,
                "category_id": "",
            },
        )
        context.update(
            {
                "categories": list(Category.objects.all().order_by("name")),
                "statuses": PostStatus.choices,
                "is_edit": False,
            }
        )
        return context

    def post(self, request: HttpRequest) -> HttpResponse:
        form_data = {
            "title": request.POST.get("title", ""),
            "content": request.POST.get("content", ""),
            "status": request.POST.get("status", PostStatus.DRAFT),
            "category_id": request.POST.get("category_id", ""),
        }
        try:
            normalized_content = normalize_web_content(form_data["content"])
            post = PostService.create_post(
                title=form_data["title"],
                content=normalized_content,
                status=form_data["status"],
                category_id=form_data["category_id"] or None,
                current_user=request.user,
            )
            messages.success(request, "Post created successfully.")
            return redirect("posts:detail", post_id=post.id)
        except (DomainError, ValueError) as exc:
            detail = exc.detail if isinstance(exc, DomainError) else str(exc)
            messages.error(request, detail)
        return self.render_to_response(self.get_context_data(form_data=form_data))


class PostUpdateView(LoginRequiredMixin, TemplateView):
    template_name = "posts/form.html"

    def dispatch(
        self, request: HttpRequest, *args: Any, **kwargs: Any
    ) -> HttpResponse:
        if not request.user.is_authenticated:
            return super().dispatch(request, *args, **kwargs)
        post_id = kwargs["post_id"]
        try:
            self.post_obj = PostService.get_post(
                post_id=post_id, current_user=request.user
            )
            if not PostService.can_manage(self.post_obj, request.user):
                messages.error(
                    request, "You do not have permission to edit this post."
                )
                return redirect("posts:detail", post_id=post_id)
        except DomainError as exc:
            messages.error(request, exc.detail)
            return redirect("posts:list")
        return super().dispatch(request, *args, **kwargs)

    def get_context_data(self, **kwargs: Any) -> Dict[str, Any]:
        context = super().get_context_data(**kwargs)
        context["post"] = self.post_obj
        context.setdefault(
            "form_data",
            {
                "title": self.post_obj.title,
                "content": extract_text(self.post_obj.content),
                "status": self.post_obj.status,
                "category_id": (
                    str(self.post_obj.category_id) if self.post_obj.category_id else ""
                ),
            },
        )
        context.update(
            {
                "categories": list(Category.objects.all().order_by("name")),
                "statuses": PostStatus.choices,
                "is_edit": True,
            }
        )
        return context

    def post(self, request: HttpRequest, post_id: UUID) -> HttpResponse:
        form_data = {
            "title": request.POST.get("title", ""),
            "content": request.POST.get("content", ""),
            "status": request.POST.get("status", self.post_obj.status),
            "category_id": request.POST.get("category_id", ""),
        }
        try:
            normalized_content = normalize_web_content(form_data["content"])
            PostService.update_post(
                post_id=post_id,
                current_user=request.user,
                title=form_data["title"],
                content=normalized_content,
                status=form_data["status"],
                category_id=form_data["category_id"] or None,
            )
            messages.success(request, "Post updated successfully.")
            return redirect("posts:detail", post_id=post_id)
        except (DomainError, ValueError) as exc:
            detail = exc.detail if isinstance(exc, DomainError) else str(exc)
            messages.error(request, detail)
        return self.render_to_response(self.get_context_data(form_data=form_data))


class PostDeleteView(LoginRequiredMixin, View):
    def get(self, request: HttpRequest, post_id: UUID) -> HttpResponse:
        return redirect("posts:detail", post_id=post_id)

    def post(self, request: HttpRequest, post_id: UUID) -> HttpResponse:
        try:
            PostService.delete_post(post_id=post_id, current_user=request.user)
            messages.success(request, "Post deleted successfully.")
            return redirect("posts:list")
        except DomainError as exc:
            messages.error(request, exc.detail)
        return redirect("posts:detail", post_id=post_id)
