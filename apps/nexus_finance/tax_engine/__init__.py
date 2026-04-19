"""
Tax Engine v2 — AI-native classification, rule-based computation.

Entry points:
    compute_tax(line, seller, buyer) -> TaxQuote
    HSNClassifier(product).classify() -> HSNResult
    classify_transaction(seller, buyer, line) -> TransactionType
"""
from .computer import compute_tax, TaxQuote, TaxComponent
from .transaction_type import classify_transaction, TransactionType
from .hsn_classifier import HSNClassifier, HSNResult
from .resolver import resolve_gst_rule

__all__ = [
    'compute_tax', 'TaxQuote', 'TaxComponent',
    'classify_transaction', 'TransactionType',
    'HSNClassifier', 'HSNResult',
    'resolve_gst_rule',
]
