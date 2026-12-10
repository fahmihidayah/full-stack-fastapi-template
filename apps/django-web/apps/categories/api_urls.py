from django.urls import path

from apps.categories import views

urlpatterns = [
    path("", views.api_category_list, name="api-category-list"),
    path("<uuid:category_id>/", views.api_category_detail, name="api-category-detail"),
]
