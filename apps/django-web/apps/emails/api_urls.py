from django.urls import path

from apps.emails import views

urlpatterns = [
    path("test-email/", views.TestEmailAPIView.as_view(), name="api-test-email"),
    path("health-check/", views.HealthCheckAPIView.as_view(), name="api-health-check"),
]
