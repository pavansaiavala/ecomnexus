import pytest
from django.db import IntegrityError

from apps.nexus_logistics.models import Carrier, ShipmentEvent
from apps.nexus_logistics.tests.factories import (
    CarrierFactory,
    ManifestFactory,
    NDRFactory,
    ShipmentEventFactory,
    ShipmentFactory,
)


@pytest.mark.django_db
class TestCarrier:
    def test_carrier_creation(self):
        carrier = CarrierFactory()
        assert carrier.code is not None
        assert carrier.is_active is True

    def test_carrier_unique_code_per_tenant(self):
        carrier1 = CarrierFactory(code='SHIPROCKET')
        # Same tenant, same code should fail
        with pytest.raises(IntegrityError):
            CarrierFactory(tenant=carrier1.tenant, code='SHIPROCKET')

    def test_get_tracking_url(self):
        carrier = CarrierFactory(
            tracking_url_template='https://track.test.com/?awb={awb}'
        )
        url = carrier.get_tracking_url('123456')
        assert url == 'https://track.test.com/?awb=123456'


@pytest.mark.django_db
class TestShipment:
    def test_shipment_creation(self):
        shipment = ShipmentFactory()
        assert shipment.awb is not None
        assert shipment.status == 'CREATED'

    def test_shipment_order_relation(self):
        shipment = ShipmentFactory()
        assert shipment.order is not None
        assert shipment in shipment.order.shipments.all()


@pytest.mark.django_db
class TestShipmentEvent:
    def test_event_creation(self):
        event = ShipmentEventFactory()
        assert event.event_type == 'IN_TRANSIT'

    def test_event_immutable(self):
        # Create event directly to test immutability
        from apps.nexus_logistics.models import ShipmentEvent
        shipment = ShipmentFactory()
        event = ShipmentEvent.objects.create(
            tenant=shipment.tenant,
            shipment=shipment,
            event_type='IN_TRANSIT',
            event_description='Test event',
            event_timestamp='2024-01-01T00:00:00Z'
        )
        # Try to modify and save
        event.event_description = "Modified"
        # Should raise IntegrityError on save
        with pytest.raises(IntegrityError):
            event.save()


@pytest.mark.django_db
class TestManifest:
    def test_manifest_creation(self):
        manifest = ManifestFactory()
        assert manifest.manifest_number is not None
        assert manifest.status == 'OPEN'

    def test_manifest_add_shipment(self):
        manifest = ManifestFactory()
        shipment = ShipmentFactory(tenant=manifest.tenant, carrier=manifest.carrier)
        manifest.shipments.add(shipment)
        manifest.update_counts()
        assert manifest.shipment_count == 1


@pytest.mark.django_db
class TestNDR:
    def test_ndr_creation(self):
        ndr = NDRFactory()
        assert ndr.attempt_number == 1
        assert ndr.status == 'OPEN'

    def test_ndr_unique_attempt(self):
        shipment = ShipmentFactory()
        NDRFactory(tenant=shipment.tenant, shipment=shipment, attempt_number=1)
        # Same shipment, same attempt should fail
        with pytest.raises(IntegrityError):
            NDRFactory(tenant=shipment.tenant, shipment=shipment, attempt_number=1)


@pytest.mark.django_db
class TestCarrierRoutingRule:
    def test_rule_evaluation_exact_match(self):
        from apps.nexus_logistics.tests.factories import CarrierRoutingRuleFactory

        rule = CarrierRoutingRuleFactory(
            conditions_json={'payment_method': 'COD'}
        )

        assert rule.evaluate({'payment_method': 'COD'}) is True
        assert rule.evaluate({'payment_method': 'PREPAID'}) is False

    def test_rule_evaluation_range(self):
        from apps.nexus_logistics.tests.factories import CarrierRoutingRuleFactory

        rule = CarrierRoutingRuleFactory(
            conditions_json={'weight_g': {'min': 0, 'max': 5000}}
        )

        assert rule.evaluate({'weight_g': 1000}) is True
        assert rule.evaluate({'weight_g': 6000}) is False

    def test_rule_evaluation_list(self):
        from apps.nexus_logistics.tests.factories import CarrierRoutingRuleFactory

        rule = CarrierRoutingRuleFactory(
            conditions_json={'pincode': ['400001', '400002']}
        )

        assert rule.evaluate({'pincode': '400001'}) is True
        assert rule.evaluate({'pincode': '500001'}) is False
