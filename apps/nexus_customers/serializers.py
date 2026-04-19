from rest_framework import serializers

from apps.nexus_core.utils.sanitizer import sanitize_plain

from .models import Customer, CustomerAddress, CustomerSegment


class CustomerAddressSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomerAddress
        fields = [
            'id', 'customer', 'line1', 'line2', 'city', 'state',
            'pincode', 'country', 'is_default', 'label',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class CustomerSerializer(serializers.ModelSerializer):
    addresses = CustomerAddressSerializer(many=True, read_only=True)

    class Meta:
        model = Customer
        fields = [
            'id', 'tenant', 'phone', 'email', 'name', 'rfm_score',
            'rfm_segment', 'cod_refused_count', 'cod_rto_count',
            'lifetime_value', 'first_order_at', 'last_order_at',
            'source_channel', 'addresses', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'rfm_score', 'rfm_segment', 'lifetime_value',
            'first_order_at', 'last_order_at', 'created_at', 'updated_at',
        ]

    def validate_name(self, value):
        return sanitize_plain(value)


class CustomerListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = [
            'id', 'phone', 'email', 'name', 'rfm_segment',
            'lifetime_value', 'source_channel', 'last_order_at',
        ]


class CustomerSegmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomerSegment
        fields = [
            'id', 'tenant', 'name', 'description', 'rules_json',
            'member_count', 'last_computed_at', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'member_count', 'last_computed_at',
            'created_at', 'updated_at',
        ]
