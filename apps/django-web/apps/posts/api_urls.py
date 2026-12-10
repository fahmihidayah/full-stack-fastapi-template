from django.urls import path

from apps.posts import views

urlpatterns = [
    path("", views.api_post_list, name="api-post-list"),
    path("<uuid:post_id>/", views.api_post_detail, name="api-post-detail"),
]
