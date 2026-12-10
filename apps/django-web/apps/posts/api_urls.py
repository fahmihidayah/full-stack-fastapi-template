from django.urls import path

from apps.posts import views

urlpatterns = [
    path("", views.PostListAPIView.as_view(), name="api-post-list"),
    path("<uuid:post_id>/", views.PostDetailAPIView.as_view(), name="api-post-detail"),
]
