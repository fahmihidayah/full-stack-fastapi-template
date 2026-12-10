from django.urls import path

from apps.categories import views

app_name = "categories"

urlpatterns = [
    path("", views.CategoryListView.as_view(), name="list"),
    path("new/", views.CategoryCreateView.as_view(), name="create"),
    path("<uuid:category_id>/edit/", views.CategoryUpdateView.as_view(), name="edit"),
    path("<uuid:category_id>/delete/", views.CategoryDeleteView.as_view(), name="delete"),
]
