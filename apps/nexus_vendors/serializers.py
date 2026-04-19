from rest_framework import serializers

from apps.nexus_core.utils.sanitizer import sanitize_plain

from .models import GRN, PurchaseOrder, Vendor, VendorDocument, VendorProduct, VendorInvoice


class VendorListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Vendor
        fields = ['id','code','name','kyc_status','payment_terms','performance_rating',
                  'is_active','created_at','updated_at']


class VendorDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = Vendor
        fields = '__all__'
        read_only_fields = ['id','tenant','performance_rating','performance_rated_at','created_at','updated_at']

    def validate_name(self, value):
        return sanitize_plain(value)


class VendorDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = VendorDocument
        fields = ['id','vendor','doc_type','file_url','file_name','status','notes','created_at']
        read_only_fields = ['id','created_at']


class VendorProductSerializer(serializers.ModelSerializer):
    class Meta:
        model = VendorProduct
        fields = ['id','tenant','vendor','vendor_sku','vendor_name','description','hsn_code',
                  'unit_cost_paise','moq','lead_time_days','mapped_product','approval_status','created_at']
        read_only_fields = ['id','tenant','approval_status','created_at']


class PurchaseOrderSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.name', read_only=True)
    class Meta:
        model = PurchaseOrder
        fields = ['id','tenant','vendor','vendor_name','po_number','status','warehouse_id',
                  'expected_delivery_date','total_paise','notes','auto_generated',
                  'confirmed_at','received_at','created_at','updated_at']
        read_only_fields = ['id','tenant','po_number','total_paise','auto_generated','created_at','updated_at']


class GRNSerializer(serializers.ModelSerializer):
    class Meta:
        model = GRN
        fields = ['id','tenant','purchase_order','grn_number','status','notes','received_at','created_at']
        read_only_fields = ['id','tenant','grn_number','created_at']


class VendorInvoiceSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.name', read_only=True)
    po_number = serializers.CharField(source='purchase_order.po_number', read_only=True)
    invoice_amount_paise = serializers.IntegerField(read_only=True)

    class Meta:
        model = VendorInvoice
        fields = ['id','tenant','vendor','vendor_name','purchase_order','po_number',
                  'invoice_number','invoice_date','total_paise','tax_paise',
                  'invoice_amount_paise','status','match_status','matched_at',
                  'discrepancy_paise','match_notes','due_date','paid_at',
                  'payment_ref','created_at','updated_at']
        read_only_fields = ['id','tenant','match_status','matched_at',
                            'discrepancy_paise','match_notes','created_at','updated_at']
