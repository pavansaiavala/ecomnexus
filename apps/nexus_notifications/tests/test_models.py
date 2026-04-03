import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_customers.tests.factories import CustomerFactory
from apps.nexus_notifications.models import (
    NotificationLog,
    NotificationPreference,
    NotificationTemplate,
)

pytestmark = pytest.mark.django_db


class TestNotificationTemplate:

    def test_create_template(self, public_tenant):
        tenant = TenantFactory()
        template = NotificationTemplate.objects.create(
            tenant=tenant, event_type='ORDER_CONFIRMED',
            channel='WHATSAPP', subject='Order Confirmed',
            body_template='Hi {{name}}, your order {{order_id}} is confirmed.',
            variables_json=['name', 'order_id'],
        )
        assert template.is_active is True
        assert template.channel == 'WHATSAPP'

    def test_unique_event_channel_per_tenant(self, public_tenant):
        tenant = TenantFactory()
        NotificationTemplate.objects.create(
            tenant=tenant, event_type='ORDER_SHIPPED',
            channel='SMS', body_template='Shipped!',
        )
        with pytest.raises(Exception):
            NotificationTemplate.objects.create(
                tenant=tenant, event_type='ORDER_SHIPPED',
                channel='SMS', body_template='Also shipped!',
            )


class TestNotificationLog:

    def test_create_log(self, public_tenant):
        tenant = TenantFactory()
        log = NotificationLog.objects.create(
            tenant=tenant, recipient_phone='+919900000001',
            channel='SMS', status='SENT', provider='msg91',
        )
        assert log.status == 'SENT'
        assert log.sent_at is not None


class TestNotificationPreference:

    def test_create_preference(self, public_tenant):
        tenant = TenantFactory()
        customer = CustomerFactory(tenant=tenant)
        pref = NotificationPreference.objects.create(
            tenant=tenant, customer=customer,
            channel='EMAIL', event_type='MARKETING',
            is_enabled=False,
        )
        assert pref.is_enabled is False
        assert customer.notification_preferences.count() == 1
