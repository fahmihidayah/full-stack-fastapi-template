from django.urls import path

from apps.categories import views

urlpatterns = [
    path("", views.CategoryListAPIView.as_view(), name="api-category-list"),
    path(
        "<uuid:category_id>/",
        views.CategoryDetailAPIView.as_view(),
        name="api-category-detail",
    ),
]
