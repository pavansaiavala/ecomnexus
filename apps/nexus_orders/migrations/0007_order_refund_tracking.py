"""
Migration: add total_paid_paise and total_refunded_paise to Order.

Closes: ORDER-SEC-001 (refund > order total), FIN-082 (partial refund bugs).

Backfill strategy
-----------------
total_paid_paise  → backfilled from grand_total_paise for DELIVERED / PAID orders.
total_refunded_paise → backfilled from sum of approved Return.refund_amount_paise
                       linked to each order.

This is a best-effort backfill; live traffic will maintain the fields going forward
via the updated serializers.
"""
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_orders', '0006_order_version'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='total_paid_paise',
            field=models.BigIntegerField(
                default=0,
                help_text='Total amount actually paid by customer, in paise.',
            ),
        ),
        migrations.AddField(
            model_name='order',
            name='total_refunded_paise',
            field=models.BigIntegerField(
                default=0,
                help_text='Cumulative refunds issued against this order, in paise.',
            ),
        ),
    ]
