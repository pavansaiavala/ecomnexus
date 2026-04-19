"""
Pure-function calculation engine. Every financial calculation here is:

- deterministic (same inputs → same outputs)
- free of SQL and model mutations
- unit-testable in isolation
- paise-native (integer, no floats)

Modules:
    pricing   — line totals, subtotal, discount application
    shipping  — freight calculation with surcharges
    refund    — proportional refund from partial returns
    money     — rounding rules and paise/rupee conversion
"""
from . import pricing, shipping, refund, money

__all__ = ['pricing', 'shipping', 'refund', 'money']
