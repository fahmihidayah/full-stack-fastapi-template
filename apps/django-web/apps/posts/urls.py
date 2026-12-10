from django.urls import path

from apps.posts import views

app_name = "posts"

urlpatterns = [
    path("", views.PostListView.as_view(), name="list"),
    path("new/", views.PostCreateView.as_view(), name="create"),
    path("<uuid:post_id>/", views.PostDetailView.as_view(), name="detail"),
    path("<uuid:post_id>/edit/", views.PostUpdateView.as_view(), name="edit"),
    path("<uuid:post_id>/delete/", views.PostDeleteView.as_view(), name="delete"),
]
