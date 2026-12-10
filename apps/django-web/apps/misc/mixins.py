from django.contrib.auth.mixins import LoginRequiredMixin, UserPassesTestMixin


class SuperuserRequiredMixin(LoginRequiredMixin, UserPassesTestMixin):
    """Require an authenticated superuser for web class-based views."""

    def test_func(self) -> bool:
        return bool(self.request.user.is_superuser)
