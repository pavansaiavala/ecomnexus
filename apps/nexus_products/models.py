from django.db import models
from mptt.models import MPTTModel, TreeForeignKey

from apps.nexus_core.models import NexusBaseModel


class ProductCategory(MPTTModel, NexusBaseModel):  # type: ignore[django-manager-missing]
    name = models.CharField(max_length=255)
    parent = TreeForeignKey(
        'self', on_delete=models.CASCADE, null=True, blank=True, related_name='children'
    )
    slug = models.SlugField(max_length=255)
    meta_title = models.CharField(max_length=255, blank=True)
    meta_description = models.TextField(blank=True)

    class MPTTMeta:
        order_insertion_by = ['name']

    class Meta:
        app_label = 'nexus_products'
        verbose_name_plural = 'Product Categories'
        unique_together = ('tenant', 'slug')

    def __str__(self):
        return self.name


class ProductAttribute(NexusBaseModel):
    name = models.CharField(max_length=255)
    values_json = models.JSONField(default=list)
    is_variant_attribute = models.BooleanField(default=False)
    display_order = models.IntegerField(default=0)

    class Meta:
        app_label = 'nexus_products'
        ordering = ['display_order']

    def __str__(self):
        return self.name


class Product(NexusBaseModel):
    STATUS_CHOICES = [
        ('DRAFT', 'Draft'),
        ('ACTIVE', 'Active'),
        ('ARCHIVED', 'Archived'),
        ('OUT_OF_STOCK', 'Out of Stock'),
    ]

    sku = models.CharField(max_length=100)
    name = models.CharField(max_length=500)
    description = models.TextField(blank=True)
    category = models.ForeignKey(
        ProductCategory, on_delete=models.SET_NULL, null=True, blank=True, related_name='products'
    )
    hsn_code = models.CharField(max_length=20, blank=True)
    # AI-classified HSN awaiting human review (populated by the nightly
    # `classify_products_nightly` task; written to `hsn_code` automatically
    # when confidence >= AI_CONFIDENCE_THRESHOLD).
    suggested_hsn_code = models.CharField(max_length=20, blank=True, db_index=True)
    hsn_classified_at = models.DateTimeField(null=True, blank=True)
    tax_class = models.CharField(max_length=50, blank=True)
    brand = models.CharField(max_length=255, blank=True)
    weight = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    dimensions = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    is_custom_product = models.BooleanField(default=False)
    production_sla_hours = models.IntegerField(null=True, blank=True)

    # Warranty
    warranty_months = models.IntegerField(
        default=0,
        help_text='0 = no warranty. Creates WarrantyRecord on delivery when WARRANTY plugin active.',
    )

    class Meta:
        app_label = 'nexus_products'
        unique_together = ('tenant', 'sku')

    def __str__(self):
        return f"{self.sku} — {self.name}"


class ProductVariant(NexusBaseModel):
    STOCK_STATUS_CHOICES = [
        ('IN_STOCK', 'In Stock'),
        ('OUT_OF_STOCK', 'Out of Stock'),
        ('LOW_STOCK', 'Low Stock'),
        ('DISCONTINUED', 'Discontinued'),
    ]

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='variants')
    sku = models.CharField(max_length=100)
    attributes_json = models.JSONField(default=dict)
    price = models.BigIntegerField(help_text='Price in paise')
    compare_price = models.BigIntegerField(null=True, blank=True, help_text='Compare-at price in paise')
    cost_price = models.BigIntegerField(null=True, blank=True, help_text='Cost price in paise')
    weight_override = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    stock_status = models.CharField(max_length=20, choices=STOCK_STATUS_CHOICES, default='IN_STOCK')

    class Meta:
        app_label = 'nexus_products'
        unique_together = ('tenant', 'sku')

    def __str__(self):
        return f"{self.sku} ({self.product.name})"


class ProductImage(NexusBaseModel):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='images')
    variant = models.ForeignKey(
        ProductVariant, on_delete=models.SET_NULL, null=True, blank=True, related_name='images'
    )
    url = models.URLField(max_length=1000)
    alt_text = models.CharField(max_length=500, blank=True)
    display_order = models.IntegerField(default=0)
    is_primary = models.BooleanField(default=False)

    class Meta:
        app_label = 'nexus_products'
        ordering = ['display_order']

    def __str__(self):
        return f"Image for {self.product.sku} (order: {self.display_order})"


class ProductBundle(NexusBaseModel):
    """
    A bundle/kit SKU made up of component products.
    When a bundle is sold, inventory is deducted from each component.
    """
    bundle_product = models.ForeignKey(
        Product, on_delete=models.CASCADE,
        related_name='bundle_components',
        help_text='The parent bundle/kit product',
    )
    component_variant = models.ForeignKey(
        ProductVariant, on_delete=models.CASCADE,
        related_name='used_in_bundles',
    )
    quantity = models.IntegerField(default=1, help_text='Units of this component per bundle sold')

    class Meta:
        app_label = 'nexus_products'
        unique_together = ('bundle_product', 'component_variant')
        indexes = [models.Index(fields=['tenant', 'bundle_product'])]

    def __str__(self):
        return f"Bundle {self.bundle_product.sku}: {self.component_variant.sku} x{self.quantity}"
