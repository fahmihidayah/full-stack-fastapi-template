from django.urls import path

from apps.emails import views

urlpatterns = [
    path("test-email/", views.api_test_email, name="api-test-email"),
    path("health-check/", views.api_health_check, name="api-health-check"),
]
