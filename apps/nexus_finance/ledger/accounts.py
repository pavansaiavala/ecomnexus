"""Canonical chart of accounts. Used as `account` string in FinancialLedger rows."""


class ACCOUNTS:
    # Asset
    CASH = 'CASH'
    BANK = 'BANK'
    RECEIVABLES = 'RECEIVABLES'
    COD_HOLDING = 'COD_HOLDING'            # carrier has collected but not remitted
    INVENTORY = 'INVENTORY'
    # Liability
    REFUNDS_PAYABLE = 'REFUNDS_PAYABLE'
    TAX_PAYABLE_CGST = 'TAX_PAYABLE_CGST'
    TAX_PAYABLE_SGST = 'TAX_PAYABLE_SGST'
    TAX_PAYABLE_IGST = 'TAX_PAYABLE_IGST'
    TAX_PAYABLE_VAT = 'TAX_PAYABLE_VAT'
    # Income / Expense
    REVENUE = 'REVENUE'
    REFUNDS = 'REFUNDS'
    SHIPPING_INCOME = 'SHIPPING_INCOME'
    COMMISSION_EXPENSE = 'COMMISSION_EXPENSE'
    SHIPPING_EXPENSE = 'SHIPPING_EXPENSE'
    COD_HANDLING_EXPENSE = 'COD_HANDLING_EXPENSE'
    # Catch-all
    SUSPENSE = 'SUSPENSE'
