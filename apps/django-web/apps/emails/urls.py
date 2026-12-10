from django.urls import path

from apps.emails import views

app_name = "emails"

urlpatterns = [
    path("test/", views.TestEmailView.as_view(), name="test"),
]
