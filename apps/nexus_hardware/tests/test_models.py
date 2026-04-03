import pytest

from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_hardware.models import BridgeAgent, HardwareDevice, PrintJob

pytestmark = pytest.mark.django_db


class TestHardwareDevice:
    def test_create_device(self, public_tenant):
        tenant = TenantFactory()
        device = HardwareDevice.objects.create(
            tenant=tenant, name='Zebra ZD421',
            device_type='LABEL_PRINTER', connection_type='USB',
            identifier='/dev/usb/lp0', store='WH-Mumbai',
        )
        assert device.is_active is True
        assert device.device_type == 'LABEL_PRINTER'

    def test_all_device_types(self, public_tenant):
        expected = {'LABEL_PRINTER', 'RECEIPT_PRINTER', 'BARCODE_SCANNER', 'WEIGHING_SCALE', 'CUSTOMER_DISPLAY'}
        actual = {c[0] for c in HardwareDevice.DEVICE_TYPE_CHOICES}
        assert actual == expected


class TestPrintJob:
    def test_create_print_job(self, public_tenant):
        tenant = TenantFactory()
        device = HardwareDevice.objects.create(
            tenant=tenant, name='Label Printer',
            device_type='LABEL_PRINTER',
        )
        job = PrintJob.objects.create(
            tenant=tenant, device=device,
            job_type='LABEL', payload='^XA^FO50,50^ADN,36,20^FDTEST^FS^XZ',
        )
        assert job.status == 'QUEUED'


class TestBridgeAgent:
    def test_create_agent(self, public_tenant):
        tenant = TenantFactory()
        agent = BridgeAgent.objects.create(
            tenant=tenant, hostname='warehouse-pc-01',
            ip_address='192.168.1.100', store='WH-Mumbai',
            version='1.0.0', websocket_port=9001,
        )
        assert agent.is_online is False
        assert 'Offline' in str(agent)
