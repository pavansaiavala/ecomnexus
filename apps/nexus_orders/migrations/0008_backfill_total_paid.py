"""
Migration: backfill total_paid_paise from grand_total_paise.

NEW-002 (P1) — After 0007 added the column (default=0), this migration
sets sensible values for existing orders based on their status.

Backfill rules
--------------
DELIVERED / SHIPPED / OUT_FOR_DELIVERY  →  total_paid_paise = grand_total_paise
CANCELLED / PENDING / PENDING_PAYMENT   →  total_paid_paise = 0  (already default)
All other statuses                       →  left as-is (0)

Reverse: noop — no way to recover the prior 0 values cleanly.
"""
from django.db import migrations


PAID_STATUSES = ['DELIVERED', 'SHIPPED', 'OUT_FOR_DELIVERY']
ZERO_STATUSES = ['CANCELLED', 'PENDING', 'PENDING_PAYMENT']


def backfill_total_paid(apps, schema_editor):
    Order = apps.get_model('nexus_orders', 'Order')

    # Set total_paid_paise = grand_total_paise for orders that have been paid
    Order.objects.filter(status__in=PAID_STATUSES).update(
        total_paid_paise=models_F('grand_total_paise')
    )

    # Explicitly set 0 for clearly unpaid statuses (already the default, but explicit)
    Order.objects.filter(status__in=ZERO_STATUSES).update(total_paid_paise=0)


def noop(apps, schema_editor):
    pass


# We use a local import inside the function to avoid import-time issues
# but F() must be available at function call time. Import at module level:
from django.db.models import F as models_F  # noqa: E402


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_orders', '0007_order_refund_tracking'),
    ]

    operations = [
        migrations.RunPython(backfill_total_paid, reverse_code=noop),
    ]
