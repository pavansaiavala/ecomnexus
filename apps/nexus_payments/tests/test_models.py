import uuid

import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_payments.models import CODRemittance, Payment, PaymentLink, Refund

pytestmark = pytest.mark.django_db


class TestPayment:

    def test_create_payment(self, public_tenant):
        tenant = TenantFactory()
        payment = Payment.objects.create(
            tenant=tenant, order_id=uuid.uuid4(),
            amount_paise=99900, currency='INR',
            method='UPI', gateway='razorpay',
            gateway_ref='pay_test123', status='CAPTURED',
        )
        assert payment.amount_paise == 99900
        assert payment.method == 'UPI'
        assert payment.status == 'CAPTURED'

    def test_payment_amounts_in_paise(self, public_tenant):
        tenant = TenantFactory()
        payment = Payment.objects.create(
            tenant=tenant, amount_paise=150075,
            method='CARD', gateway='razorpay',
        )
        assert payment.amount_paise == 150075  # ₹1,500.75


class TestRefund:

    def test_create_refund(self, public_tenant):
        tenant = TenantFactory()
        payment = Payment.objects.create(
            tenant=tenant, amount_paise=99900,
            method='UPI', gateway='razorpay', status='CAPTURED',
        )
        refund = Refund.objects.create(
            tenant=tenant, payment=payment,
            amount_paise=99900, reason='Customer requested',
        )
        assert refund.status == 'INITIATED'
        assert payment.refunds.count() == 1


class TestCODRemittance:

    def test_create_cod_remittance(self, public_tenant):
        tenant = TenantFactory()
        remittance = CODRemittance.objects.create(
            tenant=tenant, carrier='shiprocket', awb='SR123456',
            expected_paise=150000, received_paise=148000,
            discrepancy_paise=2000,
        )
        assert remittance.discrepancy_paise == 2000
        assert remittance.status == 'PENDING'


class TestPaymentLink:

    def test_create_payment_link(self, public_tenant):
        from django.utils import timezone

        tenant = TenantFactory()
        link = PaymentLink.objects.create(
            tenant=tenant, order_id=uuid.uuid4(),
            url='https://pay.example.com/link123',
            amount_paise=99900, gateway='razorpay',
            expires_at=timezone.now(),
        )
        assert link.paid_at is None
        assert link.amount_paise == 99900
