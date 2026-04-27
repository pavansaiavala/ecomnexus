"""
CookieJWTAuthentication — reads access token from httpOnly cookie first,
falls back to the standard Authorization: Bearer header so existing API
clients (mobile, Postman, other services) keep working without changes.
"""
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed, InvalidToken

ACCESS_COOKIE = 'nexus_access'


class CookieJWTAuthentication(JWTAuthentication):
    def authenticate(self, request):
        raw = request.COOKIES.get(ACCESS_COOKIE)
        if raw is None:
            return super().authenticate(request)
        try:
            validated = self.get_validated_token(raw)
            return self.get_user(validated), validated
        except (InvalidToken, AuthenticationFailed):
            # Cookie present but invalid/expired — don't fall through to header;
            # let the request fail so the browser knows to refresh the cookie.
            return None
