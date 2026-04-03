from django.contrib import admin

from .models import ZeronPrompt, ZeronRateLimit, ZeronTask


@admin.register(ZeronTask)
class ZeronTaskAdmin(admin.ModelAdmin):
    list_display = [
        'task_type', 'provider', 'model', 'status',
        'tokens_in', 'tokens_out', 'latency_ms', 'tenant', 'created_at',
    ]
    list_filter = ['status', 'provider', 'task_type']
    search_fields = ['task_type']
    readonly_fields = [
        'output_json', 'tokens_in', 'tokens_out', 'latency_ms',
        'error_message', 'created_at', 'updated_at',
    ]


@admin.register(ZeronPrompt)
class ZeronPromptAdmin(admin.ModelAdmin):
    list_display = ['task_type', 'version', 'is_active', 'tenant', 'created_at']
    list_filter = ['task_type', 'is_active']
    search_fields = ['task_type']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(ZeronRateLimit)
class ZeronRateLimitAdmin(admin.ModelAdmin):
    list_display = ['tenant', 'window_type', 'request_count', 'token_count', 'window_start']
    list_filter = ['window_type']
    readonly_fields = ['window_start']
