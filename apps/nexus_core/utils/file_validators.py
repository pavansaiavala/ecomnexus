"""
File upload security utilities for Nexus OMS.

Closes: PRODUCT-012 (malicious SVG), SEC-003 (stored XSS via file uploads)

Uses python-magic for magic-bytes validation (not just extension checking).
"""
import logging
from typing import Optional

from django.core.exceptions import ValidationError

logger = logging.getLogger(__name__)

# Max upload sizes
IMAGE_MAX_BYTES = 10 * 1024 * 1024   # 10 MB
DOCUMENT_MAX_BYTES = 25 * 1024 * 1024  # 25 MB

# Allowed image MIME types (SVG is explicitly excluded — it can contain JS)
ALLOWED_IMAGE_MIME_TYPES = {
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/bmp',
    'image/tiff',
}

# Mapping: allowed MIME type → expected magic bytes prefix (bytes)
# Used as a secondary sanity check when python-magic is unavailable.
MAGIC_BYTES_MAP = {
    'image/jpeg': (b'\xff\xd8\xff',),
    'image/png': (b'\x89PNG\r\n\x1a\n',),
    'image/gif': (b'GIF87a', b'GIF89a'),
    'image/webp': (b'RIFF',),           # RIFF....WEBP
    'image/bmp': (b'BM',),
    'image/tiff': (b'II*\x00', b'MM\x00*'),
}

# MIME types that are always forbidden (regardless of extension)
FORBIDDEN_MIME_TYPES = {
    'image/svg+xml',
    'text/html',
    'application/javascript',
    'text/javascript',
    'application/x-shockwave-flash',
}


def _detect_mime_type(file_bytes: bytes) -> Optional[str]:
    """Detect MIME type from raw bytes using python-magic if available."""
    try:
        import magic  # type: ignore[import]
        return magic.from_buffer(file_bytes, mime=True)
    except ImportError:
        logger.warning("python-magic not installed; falling back to magic-bytes sniffing")
        return None
    except Exception as exc:
        logger.warning("python-magic detection failed: %s", exc)
        return None


def _sniff_mime_from_bytes(file_bytes: bytes) -> Optional[str]:
    """Minimal magic-bytes sniff used when python-magic is unavailable."""
    for mime, signatures in MAGIC_BYTES_MAP.items():
        for sig in signatures:
            if file_bytes[:len(sig)] == sig:
                return mime
    # Detect WEBP more precisely (RIFF....WEBP)
    if file_bytes[:4] == b'RIFF' and len(file_bytes) >= 12 and file_bytes[8:12] == b'WEBP':
        return 'image/webp'
    return None


def validate_image_upload(uploaded_file) -> None:
    """
    Validate an uploaded image file.

    Raises django.core.exceptions.ValidationError if:
      - File exceeds IMAGE_MAX_BYTES
      - File extension is .svg (blocked entirely)
      - MIME type is forbidden (svg+xml, html, javascript, etc.)
      - Detected MIME type is not in ALLOWED_IMAGE_MIME_TYPES
      - Magic bytes don't match declared MIME type

    Usage::
        validate_image_upload(request.FILES['image'])
    """
    # --- 1. Size check ---
    if uploaded_file.size > IMAGE_MAX_BYTES:
        raise ValidationError(
            f"Image file too large. Maximum allowed size is "
            f"{IMAGE_MAX_BYTES // (1024 * 1024)} MB."
        )

    # --- 2. Extension check: block SVG unconditionally ---
    name = getattr(uploaded_file, 'name', '') or ''
    if name.lower().endswith('.svg'):
        raise ValidationError(
            "SVG files are not allowed as product images due to security restrictions."
        )

    # --- 3. Read header bytes for magic detection (rewind after) ---
    uploaded_file.seek(0)
    header_bytes = uploaded_file.read(512)
    uploaded_file.seek(0)

    # --- 4. Detect real MIME type ---
    detected_mime = _detect_mime_type(header_bytes)
    if detected_mime is None:
        detected_mime = _sniff_mime_from_bytes(header_bytes)

    if detected_mime is None:
        raise ValidationError(
            "Could not determine file type. Please upload a valid image (JPEG, PNG, GIF, WebP)."
        )

    # --- 5. Reject forbidden MIME types ---
    if detected_mime in FORBIDDEN_MIME_TYPES:
        raise ValidationError(
            f"File type '{detected_mime}' is not allowed."
        )

    # --- 6. Enforce allowlist ---
    if detected_mime not in ALLOWED_IMAGE_MIME_TYPES:
        raise ValidationError(
            f"File type '{detected_mime}' is not permitted. "
            f"Allowed types: JPEG, PNG, GIF, WebP, BMP, TIFF."
        )

    # --- 7. Magic bytes consistency check (double-check declared vs actual) ---
    if detected_mime in MAGIC_BYTES_MAP:
        signatures = MAGIC_BYTES_MAP[detected_mime]
        if not any(header_bytes[:len(sig)] == sig for sig in signatures):
            # Special handling for WEBP
            if detected_mime == 'image/webp' and not (
                header_bytes[:4] == b'RIFF' and header_bytes[8:12] == b'WEBP'
            ):
                raise ValidationError(
                    "File content does not match its detected type. Upload may be corrupted or spoofed."
                )
            elif detected_mime != 'image/webp':
                raise ValidationError(
                    "File content does not match its detected type. Upload may be corrupted or spoofed."
                )
