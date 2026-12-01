from django.conf import settings
from django.core.exceptions import SuspiciousFileOperation
from django.http import Http404, HttpResponse, JsonResponse
from django.views.static import serve

from apps.core.exceptions import NOT_FOUND
from apps.core.validation import ValidationFailed


def health(request):
    return HttpResponse("ok", content_type="text/plain")


def json_not_found(request, exception=None):
    return JsonResponse({"errors": [NOT_FOUND]}, status=404)


def public_media(request, path):
    try:
        response = serve(request, path, document_root=settings.MEDIA_ROOT)
    except (Http404, SuspiciousFileOperation):
        return json_not_found(request)
    response["X-Content-Type-Options"] = "nosniff"
    response["Content-Security-Policy"] = "default-src 'none'; sandbox"
    return response


def param(request, key):
    data = request.data
    if hasattr(data, "get") and key in data:
        return data.get(key)
    return request.query_params.get(key)


def text_param(request, key, attribute=None):
    value = param(request, key)
    if value is None or isinstance(value, str):
        return value
    raise ValidationFailed([f"{attribute or key.capitalize()} no es válido"])
