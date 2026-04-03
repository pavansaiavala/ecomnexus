from django.db import models

from apps.nexus_core.managers import NexusTenantManager

from .models import FulfilmentType, OrderStatus


class OrderManager(NexusTenantManager):
    """
    Extends NexusTenantManager with order-specific querysets.
    """

    def self_ship(self):
        """Only self-ship orders. Used for all OMS operational views."""
        return self.get_queryset().filter(
            fulfilment_type=FulfilmentType.SELF_SHIP
        )

    def platform_fulfilled(self):
        """Platform orders — analytics only."""
        return self.get_queryset().filter(
            fulfilment_type=FulfilmentType.PLATFORM_FULFILLED
        )

    def ongoing(self):
        """
        Self-ship orders that need operator attention.
        Used for the main OMS dashboard Ongoing Orders list.
        """
        ONGOING_STATUSES = [
            OrderStatus.CONFIRMED,
            OrderStatus.PROCESSING,
            OrderStatus.PACKED,
            OrderStatus.READY_FOR_PICKUP,
            OrderStatus.ON_HOLD,
            OrderStatus.UNDER_REVIEW,
        ]
        return self.self_ship().filter(status__in=ONGOING_STATUSES)

    def pending_dispatch(self):
        """Packed orders ready for manifest and carrier pickup."""
        return self.self_ship().filter(
            status__in=[
                OrderStatus.PACKED,
                OrderStatus.READY_FOR_PICKUP,
            ]
        )

    def in_transit(self):
        """Dispatched orders currently with carrier."""
        return self.self_ship().filter(
            status__in=[
                OrderStatus.SHIPPED,
                OrderStatus.IN_LOGISTICS,
                OrderStatus.OUT_FOR_DELIVERY,
            ]
        )

    def completed(self):
        """Terminal status orders — for completed orders tab."""
        COMPLETED_STATUSES = [
            OrderStatus.DELIVERED,
            OrderStatus.CANCELLED,
            OrderStatus.RTO_DELIVERED,
            OrderStatus.LOST_IN_TRANSIT,
        ]
        return self.self_ship().filter(status__in=COMPLETED_STATUSES)

    def cod_orders(self):
        """All undelivered COD orders."""
        return self.self_ship().filter(
            is_cod=True
        ).exclude(
            status__in=[
                OrderStatus.DELIVERED,
                OrderStatus.CANCELLED,
                OrderStatus.RTO_DELIVERED,
            ]
        )

    def high_risk(self):
        """Orders with ai_risk_score above 70."""
        return self.self_ship().filter(ai_risk_score__gte=70)

    def for_customer(self, customer_id):
        return self.get_queryset().filter(customer_id=customer_id)

    def created_today(self):
        from django.utils import timezone
        today = timezone.now().date()
        return self.get_queryset().filter(created_at__date=today)

    def revenue_today(self):
        """Returns total grand_total_paise for delivered orders today."""
        from django.db.models import Sum
        from django.utils import timezone
        today = timezone.now().date()
        result = self.self_ship().filter(
            status=OrderStatus.DELIVERED,
            delivered_at__date=today
        ).aggregate(total=Sum('grand_total_paise'))
        return result['total'] or 0
