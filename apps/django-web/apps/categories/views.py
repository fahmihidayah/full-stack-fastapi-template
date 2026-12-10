from typing import Any, Dict
from uuid import UUID

from django.contrib import messages
from django.contrib.auth.mixins import LoginRequiredMixin
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import redirect
from django.views import View
from django.views.generic import ListView, TemplateView

from apps.categories.services import CategoryService, _UNSET, serialize_category
from apps.misc.api import JsonAPIView
from apps.misc.exceptions import DomainError
from apps.misc.mixins import SuperuserRequiredMixin


# -----------------------------------------------------------------------------
# JSON API views (/api/v1/categories/)
# -----------------------------------------------------------------------------


class CategoryListAPIView(JsonAPIView):
    http_method_names = ["get", "post"]
    superuser_methods = ("POST",)

    def get(self, request: HttpRequest) -> JsonResponse:
        skip, limit = self.parse_pagination()
        categories, count = CategoryService.list_categories(skip=skip, limit=limit)
        return JsonResponse(
            {
                "data": [serialize_category(c) for c in categories],
                "count": count,
            }
        )

    def post(self, request: HttpRequest) -> JsonResponse:
        payload = self.parse_json()
        category = CategoryService.create_category(
            name=payload.get("name"),
            slug=payload.get("slug"),
            description=payload.get("description"),
        )
        return JsonResponse(serialize_category(category), status=200)


class CategoryDetailAPIView(JsonAPIView):
    http_method_names = ["get", "put", "delete"]
    superuser_methods = ("PUT", "DELETE")

    def get(self, request: HttpRequest, category_id: UUID) -> JsonResponse:
        category = CategoryService.get_category(category_id=category_id)
        return JsonResponse(serialize_category(category))

    def put(self, request: HttpRequest, category_id: UUID) -> JsonResponse:
        payload = self.parse_json()
        category = CategoryService.update_category(
            category_id=category_id,
            name=payload.get("name", _UNSET),
            slug=payload.get("slug", _UNSET),
            description=payload.get("description", _UNSET),
        )
        return JsonResponse(serialize_category(category))

    def delete(self, request: HttpRequest, category_id: UUID) -> JsonResponse:
        CategoryService.delete_category(category_id=category_id)
        return JsonResponse({"message": "Category deleted successfully"})


# -----------------------------------------------------------------------------
# Web views (/categories/)
# -----------------------------------------------------------------------------


class CategoryListView(LoginRequiredMixin, ListView):
    template_name = "categories/list.html"
    context_object_name = "categories"

    def get_queryset(self):
        return CategoryService.list_categories_with_counts()


class CategoryCreateView(SuperuserRequiredMixin, TemplateView):
    template_name = "categories/form.html"

    def get_context_data(self, **kwargs: Any) -> Dict[str, Any]:
        context = super().get_context_data(**kwargs)
        context.setdefault("form_data", {"name": "", "slug": "", "description": ""})
        context["is_edit"] = False
        return context

    def post(self, request: HttpRequest) -> HttpResponse:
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
        return self.render_to_response(self.get_context_data(form_data=form_data))


class CategoryUpdateView(SuperuserRequiredMixin, TemplateView):
    template_name = "categories/form.html"

    def dispatch(
        self, request: HttpRequest, *args: Any, **kwargs: Any
    ) -> HttpResponse:
        if not request.user.is_authenticated or not request.user.is_superuser:
            return super().dispatch(request, *args, **kwargs)
        try:
            self.category = CategoryService.get_category(
                category_id=kwargs["category_id"]
            )
        except DomainError as exc:
            messages.error(request, exc.detail)
            return redirect("categories:list")
        return super().dispatch(request, *args, **kwargs)

    def get_context_data(self, **kwargs: Any) -> Dict[str, Any]:
        context = super().get_context_data(**kwargs)
        context["category"] = self.category
        context.setdefault(
            "form_data",
            {
                "name": self.category.name,
                "slug": self.category.slug,
                "description": self.category.description or "",
            },
        )
        context["is_edit"] = True
        return context

    def post(self, request: HttpRequest, category_id: UUID) -> HttpResponse:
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
        return self.render_to_response(self.get_context_data(form_data=form_data))


class CategoryDeleteView(SuperuserRequiredMixin, View):
    def get(self, request: HttpRequest, category_id: UUID) -> HttpResponse:
        return redirect("categories:list")

    def post(self, request: HttpRequest, category_id: UUID) -> HttpResponse:
        try:
            CategoryService.delete_category(category_id=category_id)
            messages.success(request, "Category deleted successfully.")
        except DomainError as exc:
            messages.error(request, exc.detail)
        return redirect("categories:list")
