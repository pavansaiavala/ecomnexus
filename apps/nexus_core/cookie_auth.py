"""
HttpOnly cookie-based JWT auth views.

Wraps the existing NexusTokenObtainPairView flow: on success, tokens are
set as httpOnly SameSite=Lax cookies instead of (or in addition to) being
returned in the response body. The body still contains the access token so
existing mobile / non-browser clients keep working without changes.

Cookie names:
  nexus_access   — access token, max_age 15m, path /
  nexus_refresh  — refresh token, max_age 7d, path /api/v1/auth/cookie/refresh/
"""
from __future__ import annotations

import logging

from django.conf import settings
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.tokens import RefreshToken

logger = logging.getLogger(__name__)

ACCESS_COOKIE = 'nexus_access'
REFRESH_COOKIE = 'nexus_refresh'
_SECURE = getattr(settings, 'SESSION_COOKIE_SECURE', False)
_SAMESITE = 'Lax'


def _set_cookies(response: Response, access: str, refresh: str) -> None:
    response.set_cookie(
        ACCESS_COOKIE, access,
        max_age=15 * 60,
        httponly=True,
        secure=_SECURE,
        samesite=_SAMESITE,
        path='/',
    )
    response.set_cookie(
        REFRESH_COOKIE, refresh,
        max_age=7 * 24 * 60 * 60,
        httponly=True,
        secure=_SECURE,
        samesite=_SAMESITE,
        path='/api/v1/auth/cookie/refresh/',
    )


def _clear_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path='/')
    response.delete_cookie(REFRESH_COOKIE, path='/api/v1/auth/cookie/refresh/')


class CookieLoginView(APIView):
    """
    POST /api/v1/auth/cookie/login/
    Accepts email + password, delegates to NexusTokenObtainPairSerializer,
    then sets httpOnly cookies in addition to returning tokens in body.
    """
    permission_classes = [AllowAny]
    throttle_scope = 'login'

    def post(self, request):
        from apps.nexus_core.serializers import NexusTokenObtainPairSerializer
        serializer = NexusTokenObtainPairSerializer(
            data=request.data, context={'request': request}
        )
        try:
            serializer.is_valid(raise_exception=True)
        except TokenError as e:
            raise InvalidToken(e.args[0])

        data = serializer.validated_data
        response = Response(data, status=status.HTTP_200_OK)
        _set_cookies(response, str(data['access']), str(data['refresh']))
        return response


class CookieRefreshView(APIView):
    """
    POST /api/v1/auth/cookie/refresh/
    Reads the refresh cookie; issues a new access cookie (and rotated refresh cookie).
    Falls back to request body `refresh` field for API clients.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        refresh_token = (
            request.COOKIES.get(REFRESH_COOKIE)
            or request.data.get('refresh')
        )
        if not refresh_token:
            return Response(
                {'detail': 'Refresh token missing — provide cookie or body field "refresh".'},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        try:
            token = RefreshToken(refresh_token)
            access = str(token.access_token)
            refresh = str(token)  # rotated
        except TokenError as e:
            return Response({'detail': str(e)}, status=status.HTTP_401_UNAUTHORIZED)

        response = Response({'access': access}, status=status.HTTP_200_OK)
        _set_cookies(response, access, refresh)
        return response


class CookieLogoutView(APIView):
    """
    POST /api/v1/auth/cookie/logout/
    Blacklists the refresh token and clears both cookies.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        refresh_token = request.COOKIES.get(REFRESH_COOKIE) or request.data.get('refresh')
        if refresh_token:
            try:
                RefreshToken(refresh_token).blacklist()
            except Exception:
                pass

        response = Response({'detail': 'Logged out.'}, status=status.HTTP_200_OK)
        _clear_cookies(response)
        return response
