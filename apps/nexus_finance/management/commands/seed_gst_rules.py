"""
seed_gst_rules — idempotently seed platform-default GSTRule rows
(tenant=NULL) for the Tax Engine v2.

Covers the major CBIC schedule slabs (5 / 12 / 18 / 28 %) across
representative HSN ranges and the five common India transaction
types. Use `--verbose` to print every row.

Usage:
    python manage.py seed_gst_rules
    python manage.py seed_gst_rules --verbose
    python manage.py seed_gst_rules --flush   # wipe platform rules first
"""
from __future__ import annotations

from datetime import date
from decimal import Decimal

from django.core.management.base import BaseCommand


EFFECTIVE_FROM = date(2024, 1, 1)
SOURCE = 'CBIC Default Schedule (seed)'
CONFIDENCE = Decimal('0.95')

# Five domestic transaction types we seed for every HSN slab.
# Inter-state flows (full IGST) vs intra-state (CGST + SGST = total).
INTRA_TYPES = ('INTRA_STATE_B2C', 'INTRA_STATE_B2B_REG', 'INTRA_STATE_B2B_UNREG')
INTER_TYPES = ('INTER_STATE_B2C', 'INTER_STATE_B2B_REG')


def _slab(rate: int):
    """Return (cgst, sgst, igst) for a GST slab percentage."""
    half = Decimal(rate) / Decimal(2)
    return half, half, Decimal(rate)


# Each entry: (hsn_start, hsn_end, slab_percent, description,
#              cess_percent, min_paise, max_paise)
# min/max are used for slab-based rules (e.g. apparel pre/post ₹1000).
SEED_RULES = [
    # ── 5 % slab ────────────────────────────────────────────────
    ('0401', '0406', 5, 'Dairy — milk, curd, paneer', 0, None, None),
    ('1001', '1006', 5, 'Cereals — rice, wheat, maize', 0, None, None),
    ('6109', '6109', 5, 'Apparel < ₹1000 (slab)', 0, 0, 99_999),

    # ── 12 % slab ───────────────────────────────────────────────
    ('6109', '6109', 12, 'Apparel ≥ ₹1000 (slab)', 0, 100_000, None),
    ('8517', '8517', 12, 'Mobile phones', 0, None, None),
    ('4820', '4820', 12, 'Stationery — notebooks, registers', 0, None, None),

    # ── 18 % slab ───────────────────────────────────────────────
    ('3304', '3304', 18, 'Cosmetics — beauty/makeup preparations', 0, None, None),
    ('8471', '8471', 18, 'Computers & peripherals', 0, None, None),
    ('9404', '9404', 18, 'Mattresses & bedding articles', 0, None, None),
    ('9983', '9988', 18, 'Generic services — default', 0, None, None),

    # ── 28 % slab (often with Cess) ────────────────────────────
    ('2402', '2402', 28, 'Tobacco products — cigarettes etc.', 65, None, None),
    ('8703', '8703', 28, 'Motor cars', 17, None, None),
]


class Command(BaseCommand):
    help = 'Seed platform-default GSTRule rows (tenant=NULL). Idempotent.'

    def add_arguments(self, parser):
        parser.add_argument('--verbose', action='store_true',
                            help='Log every row created / updated.')
        parser.add_argument('--flush', action='store_true',
                            help='Delete existing platform (tenant=NULL) rules first.')

    def handle(self, *args, **options):
        from apps.nexus_finance.models import GSTRule

        verbose: bool = options['verbose']
        flush: bool = options['flush']

        if flush:
            deleted, _ = GSTRule.objects.filter(tenant__isnull=True).delete()
            self.stdout.write(self.style.WARNING(
                f'Flushed {deleted} existing platform-default GSTRule rows.'
            ))

        created = unchanged = 0

        for (hsn_start, hsn_end, slab, description, cess_pct,
             min_paise, max_paise) in SEED_RULES:
            cgst, sgst, igst = _slab(slab)
            cess_rate = Decimal(cess_pct)

            for txn_type in INTRA_TYPES + INTER_TYPES:
                is_inter = txn_type in INTER_TYPES

                defaults = {
                    'hsn_range_end': hsn_end,
                    'cgst_rate': Decimal('0') if is_inter else cgst,
                    'sgst_rate': Decimal('0') if is_inter else sgst,
                    'igst_rate': igst if is_inter else Decimal('0'),
                    'cess_rate': cess_rate,
                    'cess_amount_paise': 0,
                    'vat_rate': Decimal('0'),
                    'composition_rate': Decimal('0'),
                    'min_taxable_value_paise': min_paise,
                    'max_taxable_value_paise': max_paise,
                    'state_code': '',
                    'effective_until': None,
                    'confidence': CONFIDENCE,
                    'source': SOURCE,
                }

                obj, was_created = GSTRule.objects.get_or_create(
                    tenant=None,
                    hsn_range_start=hsn_start,
                    transaction_type=txn_type,
                    effective_from=EFFECTIVE_FROM,
                    # Disambiguate the slab-based apparel rules (same HSN,
                    # different taxable-value windows).
                    min_taxable_value_paise=min_paise,
                    max_taxable_value_paise=max_paise,
                    defaults=defaults,
                )
                if was_created:
                    created += 1
                    if verbose:
                        rate_str = f'IGST{igst}' if is_inter else f'CGST{cgst}+SGST{sgst}'
                        slab_str = ''
                        if min_paise is not None or max_paise is not None:
                            slab_str = f' [{min_paise or 0}-{max_paise or "∞"} paise]'
                        self.stdout.write(
                            f'  + HSN {hsn_start}-{hsn_end} {txn_type}'
                            f'{slab_str}: {rate_str} ({description})'
                        )
                else:
                    unchanged += 1
                    if verbose:
                        self.stdout.write(
                            f'  = HSN {hsn_start}-{hsn_end} {txn_type} already present'
                        )

        total = GSTRule.objects.filter(tenant__isnull=True).count()
        self.stdout.write(self.style.SUCCESS(
            f'seed_gst_rules done — created={created}, unchanged={unchanged}, '
            f'total_platform_rows={total}'
        ))
