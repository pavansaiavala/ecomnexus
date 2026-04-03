from django.contrib import admin

from .models import ClickCollectOrder, POSSale, POSSession


@admin.register(POSSession)
class POSSessionAdmin(admin.ModelAdmin):
    list_display = ['store', 'operator', 'opened_at', 'closed_at', 'sales_total_paise']
    list_filter = ['store']


@admin.register(POSSale)
class POSSaleAdmin(admin.ModelAdmin):
    list_display = ['store', 'total_paise', 'payment_method', 'operator', 'created_at']
    list_filter = ['payment_method', 'store']


@admin.register(ClickCollectOrder)
class ClickCollectOrderAdmin(admin.ModelAdmin):
    list_display = ['order_id', 'store', 'ready_at', 'collected_at']
