"""
Classify an (seller, buyer, line) tuple into a TransactionType.
"""
from __future__ import annotations

from enum import Enum


class TransactionType(str, Enum):
    # India
    INDIA_INTRA_STATE_B2C = 'INDIA_INTRA_STATE_B2C'
    INDIA_INTRA_STATE_B2B_REG = 'INDIA_INTRA_STATE_B2B_REG'
    INDIA_INTRA_STATE_B2B_UNREG = 'INDIA_INTRA_STATE_B2B_UNREG'
    INDIA_INTER_STATE_B2C = 'INDIA_INTER_STATE_B2C'
    INDIA_INTER_STATE_B2B_REG = 'INDIA_INTER_STATE_B2B_REG'
    INDIA_EXPORT_LUT = 'INDIA_EXPORT_LUT'
    INDIA_EXPORT_WITH_IGST = 'INDIA_EXPORT_WITH_IGST'
    INDIA_SEZ_LUT = 'INDIA_SEZ_LUT'
    INDIA_SEZ_WITH_IGST = 'INDIA_SEZ_WITH_IGST'
    INDIA_COMPOSITION = 'INDIA_COMPOSITION'
    INDIA_REVERSE_CHARGE = 'INDIA_REVERSE_CHARGE'
    # EU
    EU_DOMESTIC = 'EU_DOMESTIC'
    EU_OSS = 'EU_OSS'
    EU_IOSS = 'EU_IOSS'
    EU_REVERSE_CHARGE = 'EU_REVERSE_CHARGE'
    EU_EXPORT = 'EU_EXPORT'
    # UAE / GCC
    UAE_DOMESTIC = 'UAE_DOMESTIC'
    UAE_ZERO_RATED = 'UAE_ZERO_RATED'
    UAE_REVERSE_CHARGE = 'UAE_REVERSE_CHARGE'
    GCC_SPECIAL = 'GCC_SPECIAL'
    # US / Misc
    US_SALES_TAX = 'US_SALES_TAX'
    US_EXEMPT = 'US_EXEMPT'
    UNKNOWN = 'UNKNOWN'


EU_COUNTRIES = {
    'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR',
    'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO',
    'SE', 'SI', 'SK',
}

GCC_COUNTRIES = {'AE', 'SA', 'KW', 'QA', 'BH', 'OM'}


def _resolve_via_pincode(profile) -> str:
    """
    Fall back to the Pincode table when the profile has no explicit
    state_code but does have a 6-digit pincode. Lazy-imports the resolver
    to avoid any circular-import pain at module load.
    """
    pin = (
        getattr(profile, 'pincode', None)
        or getattr(profile, 'postal_code', None)
        or getattr(profile, 'zip', None)
        or getattr(profile, 'zipcode', None)
    )
    if not pin:
        return ''
    try:
        from apps.nexus_core.services.pincode_resolver import resolve_state
    except Exception:
        return ''
    return (resolve_state(pin) or '').upper()


def _seller_state(seller) -> str:
    state = (getattr(seller, 'state_code', '') or getattr(seller, 'state', '') or '').upper()
    if not state:
        state = _resolve_via_pincode(seller)
    return state


def _buyer_state(buyer) -> str:
    state = (getattr(buyer, 'state_code', '') or getattr(buyer, 'state', '') or '').upper()
    if not state:
        state = _resolve_via_pincode(buyer)
    return state


def classify_transaction(seller, buyer, line=None) -> TransactionType:
    """
    Given seller + buyer profiles (with country/state/gst/vat fields) and an
    optional line item, decide the tax transaction type.
    """
    seller_country = (getattr(seller, 'country', 'IN') or 'IN').upper()
    buyer_country = (getattr(buyer, 'country', 'IN') or 'IN').upper()

    if seller_country == 'IN':
        if getattr(seller, 'is_composition', False):
            return TransactionType.INDIA_COMPOSITION
        if buyer_country != 'IN':
            if getattr(seller, 'export_under_lut', True):
                return TransactionType.INDIA_EXPORT_LUT
            return TransactionType.INDIA_EXPORT_WITH_IGST

        # Domestic
        is_b2b = bool(getattr(buyer, 'gstin', ''))
        buyer_registered = is_b2b and bool(getattr(buyer, 'is_gst_registered', True))
        is_sez = bool(getattr(buyer, 'is_sez', False))

        if is_sez:
            return (TransactionType.INDIA_SEZ_LUT
                    if getattr(seller, 'export_under_lut', True)
                    else TransactionType.INDIA_SEZ_WITH_IGST)

        intra_state = _seller_state(seller) == _buyer_state(buyer)
        if intra_state:
            if is_b2b and buyer_registered:
                return TransactionType.INDIA_INTRA_STATE_B2B_REG
            if is_b2b:
                return TransactionType.INDIA_INTRA_STATE_B2B_UNREG
            return TransactionType.INDIA_INTRA_STATE_B2C
        else:
            if is_b2b and buyer_registered:
                return TransactionType.INDIA_INTER_STATE_B2B_REG
            return TransactionType.INDIA_INTER_STATE_B2C

    if seller_country in EU_COUNTRIES:
        if buyer_country == seller_country:
            return TransactionType.EU_DOMESTIC
        if buyer_country in EU_COUNTRIES:
            if getattr(buyer, 'vat_number', '') and getattr(buyer, 'is_vat_registered', True):
                return TransactionType.EU_REVERSE_CHARGE
            return TransactionType.EU_OSS
        return TransactionType.EU_EXPORT

    if seller_country == 'AE':
        if buyer_country == 'AE':
            return TransactionType.UAE_DOMESTIC
        if buyer_country in GCC_COUNTRIES:
            return TransactionType.GCC_SPECIAL
        return TransactionType.UAE_ZERO_RATED

    if seller_country == 'US':
        if getattr(seller, 'has_nexus_in_buyer_state', False):
            return TransactionType.US_SALES_TAX
        return TransactionType.US_EXEMPT

    return TransactionType.UNKNOWN
