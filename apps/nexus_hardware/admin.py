from django.contrib import admin

from .models import BridgeAgent, HardwareDevice, PrintJob


@admin.register(HardwareDevice)
class HardwareDeviceAdmin(admin.ModelAdmin):
    list_display = ['name', 'device_type', 'connection_type', 'store', 'is_active', 'last_seen_at']
    list_filter = ['device_type', 'is_active']


@admin.register(PrintJob)
class PrintJobAdmin(admin.ModelAdmin):
    list_display = ['device', 'job_type', 'status', 'sent_at', 'printed_at']
    list_filter = ['job_type', 'status']


@admin.register(BridgeAgent)
class BridgeAgentAdmin(admin.ModelAdmin):
    list_display = ['hostname', 'store', 'is_online', 'version', 'last_heartbeat_at']
    list_filter = ['is_online']
