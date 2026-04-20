"""
GSTIN (Goods and Services Tax Identification Number) validator.

Format: 15 chars
  [SS][PPPPPPPPPP][E][Z][C]
  - SS        : 2-digit numeric state code (01-38)
  - PPPPPPPPPP: 10-char PAN (AAAAA9999A)
  - E         : 1-char entity code (1-9 or A-Z)
  - Z         : literal 'Z'
  - C         : 1-char check digit (base-36 alphabet)

We do NOT call the GSTN API here (that's Phase 2 extended). We do
validate structure + run the official mod-36 check-digit algorithm
used by the GSTN portal.

Public API
----------
- `validate_gstin(gstin)`          -> dict with validation details
- `extract_state_from_gstin(gstin)`-> state_code or None
- `gstin_regex_validator`          -> Django RegexValidator for models
"""
from __future__ import annotations

import re
from typing import Optional, TypedDict

from django.core.validators import RegexValidator


# ─── Regex helpers ────────────────────────────────────────────────

_GSTIN_FULL_RE = re.compile(r'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$')
_GSTIN_SHAPE_RE = re.compile(r'^[0-9A-Z]{15}$')
_PAN_RE = re.compile(r'^[A-Z]{5}[0-9]{4}[A-Z]$')

# Django model-field validator (shape-only — the full semantic check
# should be done in a form or service using `validate_gstin`).
gstin_regex_validator = RegexValidator(
    regex=_GSTIN_FULL_RE,
    message=(
        'Enter a valid 15-character GSTIN. Format: 2-digit state code + '
        '10-char PAN + 1 entity char + Z + 1 checksum char.'
    ),
    code='invalid_gstin',
)


# ─── Numeric state code → ISO 3166-2:IN letter code ──────────────
# Covers all 28 states + 8 UTs + the GST-only codes 97 (Other Territory)
# and 99 (Centre Jurisdiction). Values match the seed_pincodes command.
STATE_CODE_MAP = {
    '01': 'JK',  # Jammu & Kashmir
    '02': 'HP',  # Himachal Pradesh
    '03': 'PB',  # Punjab
    '04': 'CH',  # Chandigarh
    '05': 'UT',  # Uttarakhand
    '06': 'HR',  # Haryana
    '07': 'DL',  # Delhi
    '08': 'RJ',  # Rajasthan
    '09': 'UP',  # Uttar Pradesh
    '10': 'BR',  # Bihar
    '11': 'SK',  # Sikkim
    '12': 'AR',  # Arunachal Pradesh
    '13': 'NL',  # Nagaland
    '14': 'MN',  # Manipur
    '15': 'MZ',  # Mizoram
    '16': 'TR',  # Tripura
    '17': 'ML',  # Meghalaya
    '18': 'AS',  # Assam
    '19': 'WB',  # West Bengal
    '20': 'JH',  # Jharkhand
    '21': 'OD',  # Odisha
    '22': 'CT',  # Chhattisgarh
    '23': 'MP',  # Madhya Pradesh
    '24': 'GJ',  # Gujarat
    '25': 'DD',  # Daman & Diu (legacy; post-2020 merged into 26)
    '26': 'DN',  # Dadra & Nagar Haveli and Daman & Diu
    '27': 'MH',  # Maharashtra
    '28': 'AP',  # Andhra Pradesh (old)
    '29': 'KA',  # Karnataka
    '30': 'GA',  # Goa
    '31': 'LD',  # Lakshadweep
    '32': 'KL',  # Kerala
    '33': 'TN',  # Tamil Nadu
    '34': 'PY',  # Puducherry
    '35': 'AN',  # Andaman & Nicobar
    '36': 'TG',  # Telangana
    '37': 'AP',  # Andhra Pradesh (new)
    '38': 'LA',  # Ladakh
    '97': 'OT',  # Other Territory
    '99': 'CE',  # Centre Jurisdiction
}


# ─── Check-digit algorithm (GSTN mod-36) ──────────────────────────

_CHECKCODE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'


def _compute_check_digit(gstin14: str) -> Optional[str]:
    """
    GSTN mod-36 check-digit:
      * alphabet is '0-9A-Z' (36 symbols)
      * factor alternates 1, 2, 1, 2, ...
      * for each of the first 14 chars:
            product = value * factor
            digit_sum = (product // 36) + (product % 36)
            total += digit_sum
      * check = (36 - (total % 36)) % 36

    Returns the check-digit character or None if any char is out-of-alphabet.
    """
    total = 0
    for idx, ch in enumerate(gstin14):
        val = _CHECKCODE_ALPHABET.find(ch)
        if val < 0:
            return None
        factor = 1 if idx % 2 == 0 else 2
        product = val * factor
        total += (product // 36) + (product % 36)
    return _CHECKCODE_ALPHABET[(36 - (total % 36)) % 36]


# ─── Public validation result shape ───────────────────────────────

class GSTINValidationResult(TypedDict):
    valid: bool
    state_code: Optional[str]
    pan: Optional[str]
    entity_code: Optional[str]
    check_digit_ok: bool
    errors: list[str]


def validate_gstin(gstin) -> GSTINValidationResult:
    """
    Validate a GSTIN string.

    Returns a dict:
        valid          : bool — structure + check-digit all pass
        state_code     : 2-char state letter code (e.g. 'KA') or None
        pan            : 10-char PAN extracted from positions 3-12 or None
        entity_code    : 1-char entity code (position 13) or None
        check_digit_ok : bool — whether the mod-36 checksum matches
        errors         : list of human-readable error strings
    """
    errors: list[str] = []

    if gstin is None:
        return {
            'valid': False, 'state_code': None, 'pan': None,
            'entity_code': None, 'check_digit_ok': False,
            'errors': ['GSTIN is required'],
        }

    raw = str(gstin).strip().upper()

    if len(raw) != 15:
        errors.append(f'GSTIN must be exactly 15 characters (got {len(raw)})')
    if not _GSTIN_SHAPE_RE.match(raw):
        errors.append('GSTIN may only contain uppercase A-Z and digits 0-9')

    # Early exit — can't reason about internals without a 15-char alnum string.
    if errors:
        return {
            'valid': False, 'state_code': None, 'pan': None,
            'entity_code': None, 'check_digit_ok': False,
            'errors': errors,
        }

    state_num = raw[0:2]
    pan = raw[2:12]
    entity_code = raw[12]
    z_char = raw[13]
    provided_check = raw[14]

    # 1. Full structural regex
    if not _GSTIN_FULL_RE.match(raw):
        errors.append(
            'GSTIN shape is invalid. Expected 2-digit state + 5-letter + '
            '4-digit + 1-letter PAN + entity + Z + checksum.'
        )

    # 2. State code range
    state_code = STATE_CODE_MAP.get(state_num)
    if state_code is None:
        errors.append(f"Unknown state code '{state_num}'")

    # 3. PAN pattern
    if not _PAN_RE.match(pan):
        errors.append(f"Embedded PAN '{pan}' does not match AAAAA9999A format")

    # 4. 14th position must be 'Z'
    if z_char != 'Z':
        errors.append(f"Position 14 must be 'Z' (got '{z_char}')")

    # 5. Check digit
    expected = _compute_check_digit(raw[:14])
    check_digit_ok = expected is not None and expected == provided_check
    if not check_digit_ok:
        errors.append(
            f"Checksum mismatch (expected '{expected}', got '{provided_check}')"
        )

    return {
        'valid': not errors,
        'state_code': state_code,
        'pan': pan if _PAN_RE.match(pan) else None,
        'entity_code': entity_code,
        'check_digit_ok': check_digit_ok,
        'errors': errors,
    }


def extract_state_from_gstin(gstin) -> Optional[str]:
    """
    Return the 2-letter state code embedded in a GSTIN, or None if the
    input doesn't start with a recognised numeric state code. Shape
    checks are lenient — we only read the first two characters.
    """
    if gstin is None:
        return None
    raw = str(gstin).strip().upper()
    if len(raw) < 2:
        return None
    return STATE_CODE_MAP.get(raw[:2])
