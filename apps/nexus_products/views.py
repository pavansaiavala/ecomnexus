from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsMarketingOrAbove, IsNexusAuthenticated
from apps.nexus_core.utils.file_validators import validate_image_upload

from .models import Product, ProductAttribute, ProductBundle, ProductCategory, ProductImage, ProductVariant
from .serializers import (
    ProductAttributeSerializer,
    ProductCategorySerializer,
    ProductImageSerializer,
    ProductListSerializer,
    ProductSerializer,
    ProductVariantSerializer,
)


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    throttle_scope = 'product_create'
    filterset_fields = ['status', 'category', 'brand', 'is_custom_product']
    search_fields = ['sku', 'name', 'brand']
    ordering_fields = ['name', 'created_at', 'sku']

    def get_throttles(self):
        if self.action == 'create':
            return super().get_throttles()
        return []

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsMarketingOrAbove()]

    def get_queryset(self):
        return Product.objects.filter(tenant=self.request.nexus_tenant)

    def get_serializer_class(self):
        if self.action == 'list':
            return ProductListSerializer
        return ProductSerializer

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ProductVariantViewSet(viewsets.ModelViewSet):
    serializer_class = ProductVariantSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsMarketingOrAbove()]

    def get_queryset(self):
        return ProductVariant.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ProductCategoryViewSet(viewsets.ModelViewSet):
    serializer_class = ProductCategorySerializer
    search_fields = ['name', 'slug']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsMarketingOrAbove()]

    def get_queryset(self):
        return ProductCategory.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=False, methods=['get'], url_path='tree')
    def tree(self, request):
        roots = self.get_queryset().filter(parent=None)
        serializer = self.get_serializer(roots, many=True)
        return Response(serializer.data)


class ProductAttributeViewSet(viewsets.ModelViewSet):
    serializer_class = ProductAttributeSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsMarketingOrAbove()]

    def get_queryset(self):
        return ProductAttribute.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ProductImageViewSet(viewsets.ModelViewSet):
    serializer_class = ProductImageSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsMarketingOrAbove()]

    def get_queryset(self):
        return ProductImage.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=False, methods=['post'], url_path='upload',
            permission_classes=[IsMarketingOrAbove])
    def upload_image(self, request):  # noqa: C901
        """
        Secure image upload — validates, persists to storage, creates ProductImage row.

        Request (multipart):
          image: file
          product_id: UUID (required)
          variant_id: UUID (optional)
          alt_text: str (optional)
          is_primary: bool (optional, default False)
          display_order: int (optional, default 0)

        - Rejects SVG (can contain JS).
        - Validates file type via magic bytes, not extension.
        - Max size: 10 MB.
        """
        import uuid as _uuid
        import os
        from django.core.files.storage import default_storage
        from django.core.files.base import ContentFile

        uploaded_file = request.FILES.get('image')
        if not uploaded_file:
            return Response(
                {'error': {'code': 'MISSING_FILE', 'message': 'No image file provided.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_image_upload(uploaded_file)
        except DjangoValidationError as exc:
            return Response(
                {'error': {'code': 'INVALID_FILE', 'message': getattr(exc, 'message', str(exc))}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        product_id = request.data.get('product_id')
        if not product_id:
            return Response(
                {'error': {'code': 'PRODUCT_REQUIRED', 'message': 'product_id is required.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            product = Product.objects.get(id=product_id, tenant=request.nexus_tenant)
        except Product.DoesNotExist:
            return Response(
                {'error': {'code': 'PRODUCT_NOT_FOUND', 'message': 'Product not found on this tenant.'}},
                status=status.HTTP_404_NOT_FOUND,
            )

        variant = None
        variant_id = request.data.get('variant_id')
        if variant_id:
            try:
                variant = ProductVariant.objects.get(
                    id=variant_id, product=product, tenant=request.nexus_tenant,
                )
            except ProductVariant.DoesNotExist:
                return Response(
                    {'error': {'code': 'VARIANT_NOT_FOUND', 'message': 'Variant not found for this product.'}},
                    status=status.HTTP_404_NOT_FOUND,
                )

        # Persist to storage under tenant namespace, obfuscated name
        ext = os.path.splitext(uploaded_file.name)[1].lower()[:10] or '.bin'
        safe_name = f"{_uuid.uuid4().hex}{ext}"
        key = f"tenants/{request.nexus_tenant.pk}/products/{product.pk}/{safe_name}"
        try:
            uploaded_file.seek(0)
        except Exception:
            pass
        saved_path = default_storage.save(key, ContentFile(uploaded_file.read()))
        file_url = default_storage.url(saved_path)

        image = ProductImage.objects.create(
            tenant=request.nexus_tenant,
            created_by=request.user if request.user and request.user.is_authenticated else None,
            product=product,
            variant=variant,
            url=file_url,
            alt_text=(request.data.get('alt_text') or '')[:500],
            display_order=int(request.data.get('display_order') or 0),
            is_primary=str(request.data.get('is_primary') or 'false').lower() == 'true',
        )

        return Response(
            ProductImageSerializer(image).data,
            status=status.HTTP_201_CREATED,
        )


class ProductBundleViewSet(viewsets.ModelViewSet):
    """ViewSet for ProductBundle model — bundle/kit SKU composition."""

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsMarketingOrAbove()]

    def get_serializer_class(self):
        from rest_framework import serializers as drf_serializers

        class ProductBundleSerializer(drf_serializers.ModelSerializer):
            bundle_product_sku = drf_serializers.CharField(
                source='bundle_product.sku', read_only=True
            )
            component_sku = drf_serializers.CharField(
                source='component_variant.sku', read_only=True
            )

            class Meta:
                model = ProductBundle
                fields = [
                    'id', 'bundle_product', 'bundle_product_sku',
                    'component_variant', 'component_sku', 'quantity',
                    'created_at', 'updated_at',
                ]
                read_only_fields = ['id', 'created_at', 'updated_at']

        return ProductBundleSerializer

    def get_queryset(self):
        qs = ProductBundle.objects.select_related(
            'bundle_product', 'component_variant'
        ).filter(
            tenant=self.request.nexus_tenant, is_deleted=False
        )
        if bundle_product_id := self.request.query_params.get('bundle_product'):
            qs = qs.filter(bundle_product_id=bundle_product_id)
        return qs

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )
