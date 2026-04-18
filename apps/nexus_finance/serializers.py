from rest_framework import serializers

from .models import (
    CarrierReconciliation,
    Invoice,
    PlatformSettlement,
    ReportRun,
    ReportTemplate,
    SettlementFile,
    TaxRule,
)


class TaxRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = TaxRule
        fields = [
            'id', 'tenant', 'hsn_code', 'product_type',
            'intra_state_rate', 'inter_state_rate', 'cess_rate',
            'effective_from', 'effective_to', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class InvoiceSerializer(serializers.ModelSerializer):
    total_tax_paise = serializers.IntegerField(read_only=True)

    class Meta:
        model = Invoice
        fields = [
            'id', 'tenant', 'order_id', 'number', 'gstin_seller',
            'gstin_buyer', 'line_items_json', 'subtotal_paise',
            'cgst_paise', 'sgst_paise', 'igst_paise', 'cess_paise',
            'vat_paise', 'grand_total_paise', 'total_tax_paise',
            'pdf_url', 'irn', 'is_cancelled', 'reverse_charge',
            'tax_exempt', 'composition_rate', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'pdf_url', 'irn',
            'created_at', 'updated_at',
        ]


class CarrierReconciliationSerializer(serializers.ModelSerializer):
    class Meta:
        model = CarrierReconciliation
        fields = [
            'id', 'tenant', 'carrier', 'shipment_id', 'type',
            'expected_paise', 'actual_paise', 'difference_paise',
            'status', 'claim_pdf_url', 'notes', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class SettlementFileSerializer(serializers.ModelSerializer):
    class Meta:
        model = SettlementFile
        fields = [
            'id', 'tenant', 'source', 'carrier', 'platform',
            'upload_url', 'period_start', 'period_end',
            'processed_at', 'total_rows', 'matched_count',
            'discrepancy_count', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'processed_at', 'total_rows',
            'matched_count', 'discrepancy_count', 'created_at', 'updated_at',
        ]


class PlatformSettlementSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlatformSettlement
        fields = [
            'id', 'tenant', 'platform', 'settlement_ref',
            'gross_paise', 'commission_paise', 'fulfilment_fee_paise',
            'storage_fee_paise', 'other_deductions_paise', 'net_payout_paise',
            'order_count', 'period_start', 'period_end',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class ReportTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReportTemplate
        fields = '__all__'


class ReportRunSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReportRun
        fields = '__all__'
