"""
Custom DRF exception handler for Nexus OMS.

Returns a consistent error envelope:
  {
    "error": {
      "code": "<SNAKE_CASE_CODE>",
      "message": "<human-readable message>",
      ...optional extra fields...
    }
  }

Closes: SEC-080 — no raw stack traces leak in production responses.
"""
import logging

from django.core.exceptions import PermissionDenied
from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import (
    APIException,
    AuthenticationFailed,
    MethodNotAllowed,
    NotAuthenticated,
    NotFound,
    ParseError,
    PermissionDenied as DRFPermissionDenied,
    Throttled,
    UnsupportedMediaType,
    ValidationError,
)
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_default_exception_handler

logger = logging.getLogger(__name__)

# Map DRF exception class → (code, default_message)
_EXCEPTION_MAP = {
    NotAuthenticated:       ('AUTHENTICATION_REQUIRED', 'Authentication credentials were not provided.'),
    AuthenticationFailed:   ('AUTHENTICATION_FAILED',   'Incorrect authentication credentials.'),
    DRFPermissionDenied:    ('PERMISSION_DENIED',        'You do not have permission to perform this action.'),
    NotFound:               ('NOT_FOUND',                'The requested resource was not found.'),
    MethodNotAllowed:       ('METHOD_NOT_ALLOWED',       'Method not allowed.'),
    UnsupportedMediaType:   ('UNSUPPORTED_MEDIA_TYPE',   'Unsupported media type.'),
    ParseError:             ('PARSE_ERROR',              'Malformed request.'),
    Throttled:              ('RATE_LIMIT_EXCEEDED',      'Request was throttled. Try again later.'),
    ValidationError:        ('VALIDATION_ERROR',         'Invalid input.'),
}


def nexus_exception_handler(exc, context):
    """
    Custom exception handler.

    - ValidationError → 400 with field-level detail included
    - Throttled       → 429 with retry_after
    - Known DRF exceptions → mapped code + message
    - Django Http404 / PermissionDenied → mapped to DRF equivalents
    - Unhandled / 500 → generic safe message (no trace in response)
    """
    # Convert Django core exceptions so DRF can handle them first
    if isinstance(exc, Http404):
        exc = NotFound()
    elif isinstance(exc, PermissionDenied):
        exc = DRFPermissionDenied()

    # Let DRF produce the standard Response (handles status codes, headers etc.)
    response = drf_default_exception_handler(exc, context)

    if response is None:
        # Unhandled exception — log it, return a safe 500
        logger.exception('Unhandled exception in view %s', context.get('view'))
        return Response(
            {
                'error': {
                    'code': 'INTERNAL_SERVER_ERROR',
                    'message': 'An unexpected error occurred. Please try again later.',
                }
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    # Build the envelope
    code, default_message = _EXCEPTION_MAP.get(type(exc), ('API_ERROR', str(exc)))

    error_body: dict = {
        'code': code,
        'message': default_message,
    }

    # For ValidationError, include the field-level detail
    if isinstance(exc, ValidationError):
        detail = exc.detail
        # DRF can return a list or dict
        if isinstance(detail, dict):
            error_body['fields'] = detail
        elif isinstance(detail, list):
            # Top-level non_field_errors list
            error_body['message'] = ' '.join(str(d) for d in detail)
        else:
            error_body['message'] = str(detail)

    # For Throttled, include retry information
    if isinstance(exc, Throttled) and exc.wait is not None:
        error_body['retry_after_seconds'] = int(exc.wait)
        error_body['message'] = (
            f'Request was throttled. Expected available in {int(exc.wait)} seconds.'
        )

    response.data = {'error': error_body}
    return response
