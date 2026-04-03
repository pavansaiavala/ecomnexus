from django.contrib import admin

from .models import Customer, CustomerAddress, CustomerSegment


class CustomerAddressInline(admin.TabularInline):
    model = CustomerAddress
    extra = 0
    fields = ['label', 'line1', 'city', 'state', 'pincode', 'country', 'is_default']


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = [
        'phone', 'name', 'email', 'rfm_segment', 'lifetime_value',
        'source_channel', 'tenant',
    ]
    list_filter = ['rfm_segment', 'source_channel']
    search_fields = ['phone', 'email', 'name']
    readonly_fields = [
        'rfm_score', 'rfm_segment', 'lifetime_value',
        'first_order_at', 'last_order_at', 'created_at', 'updated_at',
    ]
    inlines = [CustomerAddressInline]


@admin.register(CustomerAddress)
class CustomerAddressAdmin(admin.ModelAdmin):
    list_display = ['customer', 'label', 'city', 'state', 'pincode', 'is_default']
    list_filter = ['label', 'state']
    search_fields = ['customer__phone', 'city', 'pincode']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(CustomerSegment)
class CustomerSegmentAdmin(admin.ModelAdmin):
    list_display = ['name', 'member_count', 'last_computed_at', 'tenant']
    search_fields = ['name']
    readonly_fields = ['member_count', 'last_computed_at', 'created_at', 'updated_at']
