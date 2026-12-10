from uuid import UUID

from django.contrib import messages
from django.contrib.auth.decorators import login_required, user_passes_test
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import redirect, render
from django.views.decorators.csrf import csrf_exempt

from apps.categories.services import CategoryService, _UNSET, serialize_category
from apps.misc.api import api_view, parse_json_body, parse_pagination
from apps.misc.exceptions import DomainError


# -----------------------------------------------------------------------------
# JSON API views (/api/v1/categories/)
# -----------------------------------------------------------------------------


@csrf_exempt
@api_view(methods=("GET", "POST"), require_auth=True)
def api_category_list(request: HttpRequest) -> JsonResponse:
    if request.method == "GET":
        skip, limit = parse_pagination(request)
        categories, count = CategoryService.list_categories(skip=skip, limit=limit)
        return JsonResponse(
            {
                "data": [serialize_category(c) for c in categories],
                "count": count,
            }
        )

    if not request.user.is_superuser:
        return JsonResponse(
            {"detail": "The user doesn't have enough privileges"}, status=403
        )
    payload = parse_json_body(request)
    category = CategoryService.create_category(
        name=payload.get("name"),
        slug=payload.get("slug"),
        description=payload.get("description"),
    )
    return JsonResponse(serialize_category(category), status=200)


@csrf_exempt
@api_view(methods=("GET", "PUT", "DELETE"), require_auth=True)
def api_category_detail(request: HttpRequest, category_id: UUID) -> JsonResponse:
    if request.method == "GET":
        category = CategoryService.get_category(category_id=category_id)
        return JsonResponse(serialize_category(category))

    if not request.user.is_superuser:
        return JsonResponse(
            {"detail": "The user doesn't have enough privileges"}, status=403
        )

    if request.method == "PUT":
        payload = parse_json_body(request)
        category = CategoryService.update_category(
            category_id=category_id,
            name=payload.get("name", _UNSET),
            slug=payload.get("slug", _UNSET),
            description=payload.get("description", _UNSET),
        )
        return JsonResponse(serialize_category(category))

    CategoryService.delete_category(category_id=category_id)
    return JsonResponse({"message": "Category deleted successfully"})


# -----------------------------------------------------------------------------
# Web views (/categories/)
# -----------------------------------------------------------------------------


@login_required
def category_list_view(request: HttpRequest) -> HttpResponse:
    categories = CategoryService.list_categories_with_counts()
    return render(
        request,
        "categories/list.html",
        {"categories": categories},
    )


@login_required
@user_passes_test(lambda u: u.is_superuser)
def category_create_view(request: HttpRequest) -> HttpResponse:
    form_data = {"name": "", "slug": "", "description": ""}
    if request.method == "POST":
        form_data = {
            "name": request.POST.get("name", ""),
            "slug": request.POST.get("slug", ""),
            "description": request.POST.get("description", ""),
        }
        try:
            CategoryService.create_category(
                name=form_data["name"],
                slug=form_data["slug"] or None,
                description=form_data["description"] or None,
            )
            messages.success(request, "Category created successfully.")
            return redirect("categories:list")
        except DomainError as exc:
            messages.error(request, exc.detail)
    return render(
        request,
        "categories/form.html",
        {"form_data": form_data, "is_edit": False},
    )


@login_required
@user_passes_test(lambda u: u.is_superuser)
def category_edit_view(request: HttpRequest, category_id: UUID) -> HttpResponse:
    try:
        category = CategoryService.get_category(category_id=category_id)
    except DomainError as exc:
        messages.error(request, exc.detail)
        return redirect("categories:list")

    form_data = {
        "name": category.name,
        "slug": category.slug,
        "description": category.description or "",
    }
    if request.method == "POST":
        form_data = {
            "name": request.POST.get("name", ""),
            "slug": request.POST.get("slug", ""),
            "description": request.POST.get("description", ""),
        }
        try:
            CategoryService.update_category(
                category_id=category_id,
                name=form_data["name"],
                slug=form_data["slug"] or None,
                description=form_data["description"] or None,
            )
            messages.success(request, "Category updated successfully.")
            return redirect("categories:list")
        except DomainError as exc:
            messages.error(request, exc.detail)
    return render(
        request,
        "categories/form.html",
        {"category": category, "form_data": form_data, "is_edit": True},
    )


@login_required
@user_passes_test(lambda u: u.is_superuser)
def category_delete_view(request: HttpRequest, category_id: UUID) -> HttpResponse:
    if request.method == "POST":
        try:
            CategoryService.delete_category(category_id=category_id)
            messages.success(request, "Category deleted successfully.")
        except DomainError as exc:
            messages.error(request, exc.detail)
    return redirect("categories:list")
