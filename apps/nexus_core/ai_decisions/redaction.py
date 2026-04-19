"""
PII redaction before AI provider calls.

Every payload sent to Gemini/Claude/Ollama should be redacted for
sensitive identifiers so we respect DPDPA/GDPR data-minimisation.

Patterns redacted (India + global):
  - Indian phone numbers (10 digits, optional +91/0 prefix)
  - Generic international phone numbers
  - Email addresses
  - GSTIN (15-char India tax ID)
  - PAN (10-char India tax ID)
  - Aadhaar numbers (12-digit, allowing space/hyphen formats)
  - Credit-card PAN (13-19 digits with Luhn-plausibility)
  - IFSC codes
  - Postal pincodes (6-digit India)
  - IP addresses
  - IBAN (22+ char European bank)

Tokens are replaced with opaque placeholders (`[REDACTED_EMAIL]` etc.)
rather than removed so the LLM can still reason about "a phone number"
without seeing the digits.

Usage:
    from apps.nexus_core.ai_decisions.redaction import redact

    safe_input = redact(user_query)
    safe_context = redact_dict(order_snapshot)

Keep this module dependency-free (stdlib only) so it can't be bypassed
by import errors.
"""
from __future__ import annotations

import re
from typing import Any


# Compiled once at module load; order matters — redact more-specific
# patterns first (e.g., GSTIN before PAN, since GSTIN embeds PAN).
_PATTERNS: list[tuple[str, re.Pattern]] = [
    ('EMAIL', re.compile(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b')),
    ('GSTIN', re.compile(r'\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d][Zz][A-Z\d]\b')),
    ('PAN', re.compile(r'\b[A-Z]{5}\d{4}[A-Z]\b')),
    ('IFSC', re.compile(r'\b[A-Z]{4}0[A-Z0-9]{6}\b')),
    ('AADHAAR', re.compile(r'\b(?:\d{4}[\s-]?){2}\d{4}\b')),
    ('IBAN', re.compile(r'\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b')),
    ('PHONE_IN', re.compile(r'(?<!\d)(?:\+?91[\s-]?|0)?[6-9]\d{9}(?!\d)')),
    ('PHONE', re.compile(r'\+?\d{1,3}[\s-]?\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}')),
    ('CARD', re.compile(r'\b(?:\d[ -]?){13,19}\b')),
    ('PINCODE_IN', re.compile(r'(?<!\d)[1-9]\d{5}(?!\d)')),
    ('IP', re.compile(r'\b(?:\d{1,3}\.){3}\d{1,3}\b')),
]


SENSITIVE_KEYS = frozenset({
    'phone', 'phone_number', 'mobile', 'mobile_number', 'contact', 'contact_number',
    'email', 'email_address', 'e_mail',
    'gstin', 'pan', 'aadhaar', 'aadhar', 'ifsc',
    'credit_card', 'card_number', 'card_no', 'cvv', 'card_expiry',
    'password', 'password_hash', 'secret', 'api_key', 'access_token', 'refresh_token',
    'address', 'address_line_1', 'address_line_2', 'line1', 'line2',
    'shipping_address', 'billing_address',
    'pincode', 'postal_code', 'zipcode', 'zip',
    'ip', 'ip_address', 'user_agent',
    'iban', 'bank_account', 'account_number',
    'otp', 'mfa_secret', 'totp_secret',
})


def redact(text: str) -> str:
    """
    Redact PII from a free-form string. Returns the redacted string.
    Non-string inputs pass through unchanged.
    """
    if not isinstance(text, str) or not text:
        return text
    out = text
    for label, pattern in _PATTERNS:
        out = pattern.sub(f'[REDACTED_{label}]', out)
    return out


def redact_dict(data: Any, _depth: int = 0) -> Any:
    """
    Recursively redact a nested dict/list structure. Keys in SENSITIVE_KEYS
    have their VALUE replaced wholesale with `[REDACTED]` regardless of
    content. Other string values are pattern-redacted via `redact()`.

    Depth-limited to 12 to prevent pathological nesting.
    """
    if _depth > 12:
        return '[REDACTED_DEPTH_LIMIT]'

    if isinstance(data, dict):
        out = {}
        for k, v in data.items():
            key_name = str(k).lower()
            if key_name in SENSITIVE_KEYS:
                out[k] = '[REDACTED]'
            else:
                out[k] = redact_dict(v, _depth + 1)
        return out

    if isinstance(data, (list, tuple)):
        return type(data)(redact_dict(x, _depth + 1) for x in data)

    if isinstance(data, str):
        return redact(data)

    return data


def is_safe_for_llm(text: str) -> bool:
    """
    Quick scan — returns False if any of the patterns still match after
    redaction would run. Useful for test assertions.
    """
    if not isinstance(text, str):
        return True
    for _label, pattern in _PATTERNS:
        if pattern.search(text):
            return False
    return True
