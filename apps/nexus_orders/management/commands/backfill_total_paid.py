from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import Sum


class Command(BaseCommand):
    help = 'Backfill Order.total_paid_paise from CAPTURED Payment records'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true')
        parser.add_argument('--batch-size', type=int, default=500)

    def handle(self, *args, **opts):
        dry = opts['dry_run']
        batch = opts['batch_size']

        from apps.nexus_orders.models import Order
        from apps.nexus_payments.models import Payment

        qs = Order.objects.filter(total_paid_paise=0).iterator(chunk_size=batch)

        updated = 0
        zero_paid = 0

        for order in qs:
            captured = Payment.objects.filter(
                order_id=order.pk,
                status='CAPTURED',
            ).aggregate(total=Sum('amount_paise'))['total'] or 0

            refunded = Payment.objects.filter(
                order_id=order.pk,
                status='REFUNDED',
            ).aggregate(total=Sum('amount_paise'))['total'] or 0

            if captured > 0:
                if not dry:
                    with transaction.atomic():
                        Order.objects.filter(pk=order.pk).update(
                            total_paid_paise=captured,
                            total_refunded_paise=refunded,
                        )
                updated += 1
                self.stdout.write(f'  {order.order_number}: paid={captured}, refunded={refunded}')
            else:
                zero_paid += 1

        # COD: delivered orders with no captured payment record (cash collected by courier)
        cod_delivered = Order.objects.filter(
            total_paid_paise=0,
            payment_method='COD',
            status='DELIVERED',
        )
        for order in cod_delivered.iterator(chunk_size=batch):
            if not dry:
                Order.objects.filter(pk=order.pk).update(total_paid_paise=order.grand_total_paise)
            updated += 1
            self.stdout.write(f'  COD {order.order_number}: paid={order.grand_total_paise}')

        self.stdout.write(self.style.SUCCESS(
            f'{"DRY RUN: " if dry else ""}Updated {updated} orders. '
            f'{zero_paid} orders had no captured payments (left as 0).'
        ))
