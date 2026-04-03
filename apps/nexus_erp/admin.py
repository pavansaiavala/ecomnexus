from django.contrib import admin

from .models import ERPMapping, ERPSyncLog


@admin.register(ERPSyncLog)
class ERPSyncLogAdmin(admin.ModelAdmin):
    list_display = [
        'direction', 'entity_type', 'nexus_id', 'erp_doctype',
        'erp_name', 'status', 'synced_at', 'created_at',
    ]
    list_filter = ['direction', 'entity_type', 'status']
    search_fields = ['nexus_id', 'erp_name']
    readonly_fields = [
        'request_payload', 'response_payload', 'error_msg',
        'synced_at', 'created_at', 'updated_at',
    ]


@admin.register(ERPMapping)
class ERPMappingAdmin(admin.ModelAdmin):
    list_display = ['nexus_model', 'nexus_id', 'erp_doctype', 'erp_name', 'tenant']
    list_filter = ['nexus_model', 'erp_doctype']
    search_fields = ['nexus_id', 'erp_name']
    readonly_fields = ['created_at', 'updated_at']
