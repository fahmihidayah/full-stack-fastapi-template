from typing import Optional
from uuid import UUID

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import redirect, render
from django.views.decorators.csrf import csrf_exempt

from apps.categories.models import Category
from apps.misc.api import api_view, parse_json_body, parse_pagination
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


@csrf_exempt
@api_view(methods=("GET", "POST"), require_auth=True)
def api_post_list(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        skip, limit = parse_pagination(request)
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

    payload = parse_json_body(request)
    post = PostService.create_post(
        title=payload.get("title"),
        content=payload.get("content"),
        status=payload.get("status", PostStatus.DRAFT),
        category_id=payload.get("category_id"),
        current_user=request.user,
    )
    return JsonResponse(serialize_post_public(post), status=200)


@csrf_exempt
@api_view(methods=("GET", "PUT", "DELETE"), require_auth=True)
def api_post_detail(request: HttpRequest, post_id: UUID) -> JsonResponse:
    if request.method == "GET":
        post = PostService.get_post(post_id=post_id, current_user=request.user)
        return JsonResponse(serialize_post_public(post))

    if request.method == "PUT":
        payload = parse_json_body(request)
        post = PostService.update_post(
            post_id=post_id,
            current_user=request.user,
            title=payload.get("title", _UNSET),
            content=payload.get("content", _UNSET),
            status=payload.get("status", _UNSET),
            category_id=payload.get("category_id", _UNSET),
        )
        return JsonResponse(serialize_post_public(post))

    PostService.delete_post(post_id=post_id, current_user=request.user)
    return JsonResponse({"message": "Post deleted successfully"})


# -----------------------------------------------------------------------------
# Web views (/posts/)
# -----------------------------------------------------------------------------


@login_required
def post_list_view(request: HttpRequest) -> HttpResponse:
    categories = list(Category.objects.all().order_by("name"))
    selected_category = request.GET.get("category", "")
    selected_status = request.GET.get("status", "")
    query = request.GET.get("q", "").strip()

    category_uuid = None
    if selected_category:
        try:
            category_uuid = UUID(selected_category)
        except ValueError:
            selected_category = ""

    posts, count = PostService.list_posts(
        current_user=request.user,
        category_id=category_uuid,
        status=selected_status if selected_status in (PostStatus.DRAFT, PostStatus.PUBLISHED) else None,
        search=query or None,
    )
    return render(
        request,
        "posts/list.html",
        {
            "posts": posts,
            "count": count,
            "categories": categories,
            "selected_category": selected_category,
            "selected_status": selected_status,
            "query": query,
            "statuses": PostStatus.choices,
        },
    )


@login_required
def post_detail_view(request: HttpRequest, post_id: UUID) -> HttpResponse:
    try:
        post = PostService.get_post(post_id=post_id, current_user=request.user)
    except DomainError as exc:
        messages.error(request, exc.detail)
        return redirect("posts:list")

    return render(
        request,
        "posts/detail.html",
        {
            "post": post,
            "paragraphs": extract_paragraphs(post.content),
            "can_manage": PostService.can_manage(post, request.user),
        },
    )


@login_required
def post_create_view(request: HttpRequest) -> HttpResponse:
    categories = list(Category.objects.all().order_by("name"))
    form_data = {
        "title": "",
        "content": "",
        "status": PostStatus.DRAFT,
        "category_id": "",
    }
    if request.method == "POST":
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

    return render(
        request,
        "posts/form.html",
        {
            "form_data": form_data,
            "categories": categories,
            "statuses": PostStatus.choices,
            "is_edit": False,
        },
    )


@login_required
def post_edit_view(request: HttpRequest, post_id: UUID) -> HttpResponse:
    try:
        post = PostService.get_post(post_id=post_id, current_user=request.user)
        if not PostService.can_manage(post, request.user):
            messages.error(request, "You do not have permission to edit this post.")
            return redirect("posts:detail", post_id=post_id)
    except DomainError as exc:
        messages.error(request, exc.detail)
        return redirect("posts:list")

    categories = list(Category.objects.all().order_by("name"))
    form_data = {
        "title": post.title,
        "content": extract_text(post.content),
        "status": post.status,
        "category_id": str(post.category_id) if post.category_id else "",
    }
    if request.method == "POST":
        form_data = {
            "title": request.POST.get("title", ""),
            "content": request.POST.get("content", ""),
            "status": request.POST.get("status", post.status),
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

    return render(
        request,
        "posts/form.html",
        {
            "post": post,
            "form_data": form_data,
            "categories": categories,
            "statuses": PostStatus.choices,
            "is_edit": True,
        },
    )


@login_required
def post_delete_view(request: HttpRequest, post_id: UUID) -> HttpResponse:
    if request.method == "POST":
        try:
            PostService.delete_post(post_id=post_id, current_user=request.user)
            messages.success(request, "Post deleted successfully.")
            return redirect("posts:list")
        except DomainError as exc:
            messages.error(request, exc.detail)
    return redirect("posts:detail", post_id=post_id)
