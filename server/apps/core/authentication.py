from rest_framework.authentication import BaseAuthentication

from apps.core.tokens import user_from_token


class JWTAuthentication(BaseAuthentication):
    def authenticate(self, request):
        header = request.headers.get("Authorization", "")
        token = header.split(" ")[-1] if header else None
        user = user_from_token(token)
        return (user, token) if user else None

    def authenticate_header(self, request):
        return "Bearer"
