"""
XSS Sanitization utilities for Nexus OMS.

Closes: SEC-003 (stored XSS), PRODUCT-007 (script in product name),
        PRODUCT-012 (malicious SVG)
"""
import bleach

# Allowed tags for rich-text fields (product descriptions, notification templates)
RICH_TEXT_ALLOWED_TAGS = [
    'p', 'br', 'strong', 'em', 'u', 'ol', 'ul', 'li',
    'h1', 'h2', 'h3', 'h4', 'a', 'img', 'blockquote', 'code', 'pre',
    'table', 'thead', 'tbody', 'tr', 'th', 'td',
]
RICH_TEXT_ALLOWED_ATTRS = {
    'a': ['href', 'title', 'rel'],
    'img': ['src', 'alt', 'width', 'height'],
}


def sanitize_plain(value: str) -> str:
    """Strip ALL HTML tags from plain-text fields (names, notes, etc.)."""
    if not value:
        return value
    return bleach.clean(value, tags=[], attributes={}, strip=True)


def sanitize_rich(value: str) -> str:
    """Allow safe HTML tags only; strip dangerous tags/attributes for rich-text fields."""
    if not value:
        return value
    return bleach.clean(
        value,
        tags=RICH_TEXT_ALLOWED_TAGS,
        attributes=RICH_TEXT_ALLOWED_ATTRS,
        strip=True,
        strip_comments=True,
    )
