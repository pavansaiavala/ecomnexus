"""
Double-entry financial ledger. Immutable append-only record of every money movement.

Usage:
    from apps.nexus_finance.ledger import post_entry, get_balance, ACCOUNTS

    post_entry(
        tenant=tenant,
        entity=order,
        debits=[(ACCOUNTS.RECEIVABLES, order.grand_total_paise)],
        credits=[(ACCOUNTS.REVENUE, order.grand_total_paise)],
        description='Order confirmed',
    )

    cash_balance = get_balance(tenant, ACCOUNTS.CASH)
"""
from .service import post_entry, get_balance, LedgerViolation
from .accounts import ACCOUNTS

__all__ = ['post_entry', 'get_balance', 'LedgerViolation', 'ACCOUNTS']
