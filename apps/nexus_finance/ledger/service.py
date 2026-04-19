"""
Double-entry ledger service. Enforces `sum(debits) == sum(credits)` for every
transaction. Inserts FinancialLedger rows atomically.
"""
from __future__ import annotations

import uuid
from typing import List, Optional, Tuple

from django.db import transaction
from django.db.models import Sum


class LedgerViolation(Exception):
    """Raised when debits != credits, or on other integrity issues."""


def post_entry(
    tenant,
    debits: List[Tuple[str, int]],
    credits: List[Tuple[str, int]],
    description: str = '',
    entity_type: str = '',
    entity_id: Optional[str] = None,
    occurred_at=None,
    idempotency_key: Optional[str] = None,
) -> str:
    """
    Write a balanced double-entry transaction.

    Args:
        tenant: Tenant instance.
        debits: [(account, paise), ...] — debit side of the transaction.
        credits: [(account, paise), ...] — credit side.
        description: Human-readable label.
        entity_type / entity_id: Optional FK to the business object causing the move.
        occurred_at: Defaults to now.
        idempotency_key: If provided and a row with this key already exists, skip.

    Returns:
        transaction_id (UUID string) grouping all the rows of this post.
    """
    from apps.nexus_finance.models import FinancialLedger
    from django.utils import timezone

    if not debits or not credits:
        raise LedgerViolation('Both debits and credits are required')

    total_debit = sum(amount for _, amount in debits)
    total_credit = sum(amount for _, amount in credits)
    if total_debit != total_credit:
        raise LedgerViolation(
            f'Unbalanced transaction: debits={total_debit} credits={total_credit}'
        )
    if total_debit <= 0:
        raise LedgerViolation('Transaction total must be positive')

    txn_id = str(uuid.uuid4())
    occurred_at = occurred_at or timezone.now()

    if idempotency_key:
        existing = FinancialLedger.objects.filter(
            tenant=tenant, idempotency_key=idempotency_key
        ).first()
        if existing:
            return existing.transaction_id

    rows = []
    for account, amount in debits:
        if amount <= 0:
            raise LedgerViolation(f'Debit amount must be positive for {account}')
        rows.append(FinancialLedger(
            tenant=tenant,
            transaction_id=txn_id,
            account=account,
            debit_paise=amount,
            credit_paise=0,
            entity_type=entity_type,
            entity_id=entity_id,
            description=description,
            occurred_at=occurred_at,
            idempotency_key=idempotency_key or '',
        ))
    for account, amount in credits:
        if amount <= 0:
            raise LedgerViolation(f'Credit amount must be positive for {account}')
        rows.append(FinancialLedger(
            tenant=tenant,
            transaction_id=txn_id,
            account=account,
            debit_paise=0,
            credit_paise=amount,
            entity_type=entity_type,
            entity_id=entity_id,
            description=description,
            occurred_at=occurred_at,
            idempotency_key=idempotency_key or '',
        ))

    with transaction.atomic():
        FinancialLedger.objects.bulk_create(rows)

    return txn_id


def get_balance(tenant, account: str, as_of=None) -> int:
    """Sum(debits) - Sum(credits) for the given account."""
    from apps.nexus_finance.models import FinancialLedger
    qs = FinancialLedger.objects.filter(tenant=tenant, account=account)
    if as_of:
        qs = qs.filter(occurred_at__lte=as_of)
    agg = qs.aggregate(d=Sum('debit_paise'), c=Sum('credit_paise'))
    return (agg['d'] or 0) - (agg['c'] or 0)
