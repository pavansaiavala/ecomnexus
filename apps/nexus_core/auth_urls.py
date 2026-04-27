from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView, TokenVerifyView

from .cookie_auth import CookieLoginView, CookieLogoutView, CookieRefreshView
from .views import (
    CurrentUserView,
    InviteAcceptView,
    InviteCreateView,
    MFADisableView,
    MFAEnrolView,
    NexusTokenObtainPairView,
    PasswordChangeView,
    SessionListView,
    SessionRevokeView,
)

urlpatterns = [
    # Bearer-token auth (API clients, mobile)
    path('login/', NexusTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('verify/', TokenVerifyView.as_view(), name='token_verify'),
    path('me/', CurrentUserView.as_view(), name='current_user'),
    # HttpOnly cookie auth (browser)
    path('cookie/login/', CookieLoginView.as_view(), name='cookie_login'),
    path('cookie/refresh/', CookieRefreshView.as_view(), name='cookie_refresh'),
    path('cookie/logout/', CookieLogoutView.as_view(), name='cookie_logout'),
    # Phase 1
    path('invite/', InviteCreateView.as_view(), name='invite_create'),
    path('invite/accept/', InviteAcceptView.as_view(), name='invite_accept'),
    path('mfa/enrol/', MFAEnrolView.as_view(), name='mfa_enrol'),
    path('mfa/', MFADisableView.as_view(), name='mfa_disable'),
    path('password/change/', PasswordChangeView.as_view(), name='password_change'),
    path('sessions/', SessionListView.as_view(), name='session_list'),
    path('sessions/<uuid:session_id>/', SessionRevokeView.as_view(), name='session_revoke'),
]
