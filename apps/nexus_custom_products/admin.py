from django.contrib import admin

from .models import DesignApproval, PrintVendor, ProductionJob


@admin.register(PrintVendor)
class PrintVendorAdmin(admin.ModelAdmin):
    list_display = ['name', 'api_type', 'turnaround_days']


@admin.register(ProductionJob)
class ProductionJobAdmin(admin.ModelAdmin):
    list_display = ['order_line_item_id', 'status', 'vendor', 'production_sla_hours', 'started_at', 'completed_at']
    list_filter = ['status']


@admin.register(DesignApproval)
class DesignApprovalAdmin(admin.ModelAdmin):
    list_display = ['production_job', 'sent_to_customer_at', 'customer_approved_at']
