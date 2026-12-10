from django.urls import path

from apps.emails import views

app_name = "emails"

urlpatterns = [
    path("test/", views.test_email_view, name="test"),
]
