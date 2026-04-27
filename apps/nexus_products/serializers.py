from rest_framework import serializers

from apps.nexus_core.utils.sanitizer import sanitize_plain, sanitize_rich

from .models import Product, ProductAttribute, ProductCategory, ProductImage, ProductVariant


class ProductCategorySerializer(serializers.ModelSerializer):
    children = serializers.SerializerMethodField()

    class Meta:
        model = ProductCategory
        fields = [
            'id', 'tenant', 'name', 'parent', 'slug', 'meta_title',
            'meta_description', 'children', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']

    def get_children(self, obj):
        children = obj.get_children().filter(is_deleted=False)
        return ProductCategorySerializer(children, many=True).data


class ProductAttributeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductAttribute
        fields = [
            'id', 'tenant', 'name', 'values_json', 'is_variant_attribute',
            'display_order', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = [
            'id', 'product', 'variant', 'url', 'alt_text',
            'display_order', 'is_primary', 'created_at',
        ]
        read_only_fields = ['id', 'created_at']


class ProductVariantSerializer(serializers.ModelSerializer):
    images = ProductImageSerializer(many=True, read_only=True)

    class Meta:
        model = ProductVariant
        fields = [
            'id', 'product', 'sku', 'attributes_json', 'price',
            'compare_price', 'cost_price', 'weight_override',
            'stock_status', 'images', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class ProductSerializer(serializers.ModelSerializer):
    variants = ProductVariantSerializer(many=True, read_only=True)
    images = ProductImageSerializer(many=True, read_only=True)
    category_name = serializers.CharField(source='category.name', read_only=True, default=None)

    class Meta:
        model = Product
        fields = [
            'id', 'tenant', 'sku', 'name', 'description', 'category',
            'category_name', 'hsn_code', 'tax_class', 'brand', 'weight',
            'dimensions', 'status', 'is_custom_product',
            'production_sla_hours', 'variants', 'images',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']

    def validate_name(self, value):
        return sanitize_plain(value)

    def validate_description(self, value):
        return sanitize_rich(value)


class ProductListSerializer(serializers.ModelSerializer):
    """Lighter serializer for list views."""
    category_name = serializers.CharField(source='category.name', read_only=True, default=None)
    variant_count = serializers.IntegerField(source='variants.count', read_only=True)
    featured_image = serializers.SerializerMethodField()
    variants = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            'id', 'sku', 'name', 'category_name', 'brand', 'status',
            'is_custom_product', 'variant_count', 'featured_image',
            'variants', 'created_at',
        ]

    def get_featured_image(self, obj):
        primary = obj.images.filter(is_primary=True, is_deleted=False).first()
        if primary:
            return primary.url
        first = obj.images.filter(is_deleted=False).first()
        return first.url if first else None

    def get_variants(self, obj):
        return [
            {'id': str(v.id), 'sku': v.sku, 'price': v.price}
            for v in obj.variants.filter(is_deleted=False).order_by('created_at')[:5]
        ]
