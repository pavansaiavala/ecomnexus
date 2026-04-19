from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove
from apps.nexus_core.utils.file_validators import validate_image_upload

from .models import Product, ProductAttribute, ProductCategory, ProductImage, ProductVariant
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
        return [IsOpsManagerOrAbove()]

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
        return [IsOpsManagerOrAbove()]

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
        return [IsOpsManagerOrAbove()]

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
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return ProductAttribute.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class ProductImageViewSet(viewsets.ModelViewSet):
    serializer_class = ProductImageSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsNexusAuthenticated()]
        return [IsOpsManagerOrAbove()]

    def get_queryset(self):
        return ProductImage.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=False, methods=['post'], url_path='upload',
            permission_classes=[IsOpsManagerOrAbove])
    def upload_image(self, request):
        """
        Secure image upload endpoint.
        - Rejects SVG files entirely (can contain embedded JS).
        - Enforces file type by magic bytes (python-magic), not just extension.
        - Max size: 10 MB.
        """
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
                {'error': {'code': 'INVALID_FILE', 'message': exc.message}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Actual storage handled by caller (e.g., upload to S3 and save URL)
        # Return success acknowledgement for downstream storage
        return Response(
            {'status': 'ok', 'filename': uploaded_file.name, 'size': uploaded_file.size},
            status=status.HTTP_200_OK,
        )
