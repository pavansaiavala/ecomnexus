from django.db import models

from apps.nexus_core.models import NexusBaseModel


class HardwareDevice(NexusBaseModel):
    """Registered hardware device connected via the bridge agent."""

    DEVICE_TYPE_CHOICES = [
        ('LABEL_PRINTER', 'Label Printer (ZPL)'),
        ('RECEIPT_PRINTER', 'Receipt Printer (ESC/POS)'),
        ('BARCODE_SCANNER', 'Barcode Scanner (HID)'),
        ('WEIGHING_SCALE', 'Weighing Scale (Serial)'),
        ('CUSTOMER_DISPLAY', 'Customer Display'),
    ]
    CONNECTION_CHOICES = [
        ('USB', 'USB'),
        ('LAN', 'LAN/Network'),
        ('BLUETOOTH', 'Bluetooth'),
        ('SERIAL', 'Serial Port'),
    ]

    name = models.CharField(max_length=255)
    device_type = models.CharField(max_length=20, choices=DEVICE_TYPE_CHOICES)
    connection_type = models.CharField(max_length=10, choices=CONNECTION_CHOICES, default='USB')
    identifier = models.CharField(
        max_length=255, blank=True,
        help_text='USB path, IP:port, Bluetooth MAC, or serial port',
    )
    store = models.CharField(max_length=100, blank=True)
    is_active = models.BooleanField(default=True)
    last_seen_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_hardware'

    def __str__(self):
        return f"{self.name} ({self.device_type})"


class PrintJob(NexusBaseModel):
    """Print job sent to a hardware device via the bridge agent."""

    STATUS_CHOICES = [
        ('QUEUED', 'Queued'),
        ('SENT', 'Sent to Bridge'),
        ('PRINTED', 'Printed'),
        ('FAILED', 'Failed'),
    ]
    JOB_TYPE_CHOICES = [
        ('LABEL', 'Shipping Label (ZPL)'),
        ('RECEIPT', 'POS Receipt (ESC/POS)'),
        ('INVOICE', 'Invoice Print'),
        ('MANIFEST', 'Manifest Print'),
    ]

    device = models.ForeignKey(
        HardwareDevice, on_delete=models.CASCADE, related_name='print_jobs',
    )
    job_type = models.CharField(max_length=10, choices=JOB_TYPE_CHOICES)
    payload = models.TextField(help_text='ZPL, ESC/POS commands, or PDF URL')
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='QUEUED')
    error_msg = models.TextField(blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    printed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_hardware'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.job_type} on {self.device.name} ({self.status})"


class BridgeAgent(NexusBaseModel):
    """Bridge agent running on operator's local machine."""

    hostname = models.CharField(max_length=255)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    store = models.CharField(max_length=100)
    version = models.CharField(max_length=20, blank=True)
    is_online = models.BooleanField(default=False)
    last_heartbeat_at = models.DateTimeField(null=True, blank=True)
    websocket_port = models.IntegerField(default=9001)

    class Meta:
        app_label = 'nexus_hardware'

    def __str__(self):
        status = 'Online' if self.is_online else 'Offline'
        return f"Bridge {self.hostname} at {self.store} ({status})"
