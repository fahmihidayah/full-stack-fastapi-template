from django.urls import path

from apps.categories import views

app_name = "categories"

urlpatterns = [
    path("", views.category_list_view, name="list"),
    path("new/", views.category_create_view, name="create"),
    path("<uuid:category_id>/edit/", views.category_edit_view, name="edit"),
    path("<uuid:category_id>/delete/", views.category_delete_view, name="delete"),
]
