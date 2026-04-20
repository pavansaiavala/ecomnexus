"""
Pure-function tax computer. Looks up the applicable GSTRule and distributes
the computed tax across components (CGST/SGST/IGST/Cess/VAT).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Optional

from .transaction_type import classify_transaction, TransactionType


@dataclass
class TaxComponent:
    name: str
    rate_percent: Decimal
    amount_paise: int


@dataclass
class TaxQuote:
    transaction_type: str
    hsn: str
    rule_id: Optional[str]
    components: List[TaxComponent]
    total_tax_paise: int
    confidence: float
    computed_at: datetime
    audit_trail: dict = field(default_factory=dict)


def _paise_of(base_paise: int, rate_percent: Decimal) -> int:
    return int((Decimal(base_paise) * rate_percent / 100).quantize(Decimal('1'), ROUND_HALF_UP))


def compute_tax(
    taxable_paise: int,
    hsn: str,
    transaction_type: TransactionType,
    rule,
    confidence: float = 1.0,
    cess_percent: Decimal = Decimal('0'),
) -> TaxQuote:
    """
    Compute tax given taxable amount, HSN, transaction type, and the resolved
    rule record. The `rule` is a GSTRule-like object with rate fields.
    """
    from django.utils import timezone

    components: List[TaxComponent] = []

    if transaction_type in (
        TransactionType.INDIA_INTRA_STATE_B2C,
        TransactionType.INDIA_INTRA_STATE_B2B_REG,
        TransactionType.INDIA_INTRA_STATE_B2B_UNREG,
    ):
        cgst_rate = Decimal(getattr(rule, 'cgst_rate', 0) or 0)
        sgst_rate = Decimal(getattr(rule, 'sgst_rate', 0) or 0)
        components.append(TaxComponent('CGST', cgst_rate, _paise_of(taxable_paise, cgst_rate)))
        components.append(TaxComponent('SGST', sgst_rate, _paise_of(taxable_paise, sgst_rate)))
    elif transaction_type in (
        TransactionType.INDIA_INTER_STATE_B2C,
        TransactionType.INDIA_INTER_STATE_B2B_REG,
        TransactionType.INDIA_SEZ_WITH_IGST,
        TransactionType.INDIA_EXPORT_WITH_IGST,
    ):
        igst_rate = Decimal(getattr(rule, 'igst_rate', 0) or 0)
        components.append(TaxComponent('IGST', igst_rate, _paise_of(taxable_paise, igst_rate)))
    elif transaction_type in (
        TransactionType.INDIA_EXPORT_LUT,
        TransactionType.INDIA_SEZ_LUT,
    ):
        components.append(TaxComponent('IGST', Decimal('0'), 0))
    elif transaction_type == TransactionType.INDIA_COMPOSITION:
        rate = Decimal(getattr(rule, 'composition_rate', 1) or 1)
        components.append(TaxComponent('COMPOSITION', rate, _paise_of(taxable_paise, rate)))
    elif transaction_type == TransactionType.EU_DOMESTIC or transaction_type == TransactionType.EU_OSS:
        vat_rate = Decimal(getattr(rule, 'vat_rate', 20) or 20)
        components.append(TaxComponent('VAT', vat_rate, _paise_of(taxable_paise, vat_rate)))
    elif transaction_type == TransactionType.UAE_DOMESTIC:
        vat_rate = Decimal(getattr(rule, 'vat_rate', 5) or 5)
        components.append(TaxComponent('VAT', vat_rate, _paise_of(taxable_paise, vat_rate)))
    elif transaction_type == TransactionType.EU_REVERSE_CHARGE:
        components.append(TaxComponent('REVERSE_CHARGE', Decimal('0'), 0))
    elif transaction_type == TransactionType.US_SALES_TAX:
        # Seller has nexus — rate comes off the rule (state/local combined).
        sales_tax_rate = Decimal(
            getattr(rule, 'vat_rate', 0) or getattr(rule, 'igst_rate', 0) or 0
        )
        components.append(TaxComponent(
            'SALES_TAX', sales_tax_rate, _paise_of(taxable_paise, sales_tax_rate)
        ))
    elif transaction_type == TransactionType.US_EXEMPT:
        # No nexus in the buyer's state — emit a zero-rate SALES_TAX
        # component so downstream invoicing can still render the line
        # without falling into the generic EXEMPT bucket.
        components.append(TaxComponent('SALES_TAX', Decimal('0'), 0))
    else:
        components.append(TaxComponent('EXEMPT', Decimal('0'), 0))

    # Optional Cess on top
    if cess_percent and cess_percent > 0:
        components.append(TaxComponent('CESS', cess_percent, _paise_of(taxable_paise, cess_percent)))

    total = sum(c.amount_paise for c in components)

    return TaxQuote(
        transaction_type=transaction_type.value if hasattr(transaction_type, 'value') else str(transaction_type),
        hsn=hsn,
        rule_id=str(getattr(rule, 'pk', '')) if rule is not None else None,
        components=components,
        total_tax_paise=total,
        confidence=confidence,
        computed_at=timezone.now(),
        audit_trail={
            'transaction_type': transaction_type.value if hasattr(transaction_type, 'value') else str(transaction_type),
            'taxable_paise': taxable_paise,
            'components': [(c.name, str(c.rate_percent), c.amount_paise) for c in components],
        },
    )
