from django.contrib import admin

from .models import Product, ProductAttribute, ProductCategory, ProductImage, ProductVariant


class ProductVariantInline(admin.TabularInline):
    model = ProductVariant
    extra = 0
    fields = ['sku', 'attributes_json', 'price', 'compare_price', 'cost_price', 'stock_status']


class ProductImageInline(admin.TabularInline):
    model = ProductImage
    extra = 0
    fields = ['url', 'alt_text', 'display_order', 'is_primary']


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ['sku', 'name', 'category', 'brand', 'status', 'tenant', 'created_at']
    list_filter = ['status', 'is_custom_product', 'brand']
    search_fields = ['sku', 'name', 'brand']
    readonly_fields = ['created_at', 'updated_at']
    inlines = [ProductVariantInline, ProductImageInline]


@admin.register(ProductVariant)
class ProductVariantAdmin(admin.ModelAdmin):
    list_display = ['sku', 'product', 'price', 'stock_status', 'tenant']
    list_filter = ['stock_status']
    search_fields = ['sku', 'product__name']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(ProductCategory)
class ProductCategoryAdmin(admin.ModelAdmin):
    list_display = ['name', 'parent', 'slug', 'tenant']
    search_fields = ['name', 'slug']
    prepopulated_fields = {'slug': ('name',)}
    readonly_fields = ['created_at', 'updated_at']


@admin.register(ProductAttribute)
class ProductAttributeAdmin(admin.ModelAdmin):
    list_display = ['name', 'is_variant_attribute', 'display_order', 'tenant']
    list_filter = ['is_variant_attribute']
    readonly_fields = ['created_at', 'updated_at']


@admin.register(ProductImage)
class ProductImageAdmin(admin.ModelAdmin):
    list_display = ['product', 'variant', 'display_order', 'is_primary']
    list_filter = ['is_primary']
    readonly_fields = ['created_at', 'updated_at']
