from django.urls import path

from apps.posts import views

app_name = "posts"

urlpatterns = [
    path("", views.post_list_view, name="list"),
    path("new/", views.post_create_view, name="create"),
    path("<uuid:post_id>/", views.post_detail_view, name="detail"),
    path("<uuid:post_id>/edit/", views.post_edit_view, name="edit"),
    path("<uuid:post_id>/delete/", views.post_delete_view, name="delete"),
]
