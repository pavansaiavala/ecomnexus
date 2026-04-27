import os
import uuid
import logging

from django.http import StreamingHttpResponse
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser, JSONParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.permissions import IsNexusAuthenticated, IsOpsManagerOrAbove

from .models import ProductImportJob
from .serializers import ProductImportJobSerializer
from .services.csv_importer import parse_file, detect_field_mapping
from .services.gtin_lookup import lookup_gtin

logger = logging.getLogger(__name__)

# CSV template headers
_TEMPLATE_HEADERS = [
    'sku', 'name', 'description', 'brand', 'price', 'compare_price',
    'cost_price', 'weight', 'hsn_code', 'status', 'category',
    'stock_status', 'warranty_months', 'gtin', 'attributes',
]

_VALID_SOURCES = {'CSV', 'XLSX', 'WOOCOMMERCE', 'SHOPIFY', 'API', 'GTIN'}


class ProductImportViewSet(viewsets.ModelViewSet):
    serializer_class = ProductImportJobSerializer
    permission_classes = [IsNexusAuthenticated]
    http_method_names = ['get', 'post', 'head', 'options']

    def get_queryset(self):
        return ProductImportJob.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )

    # ------------------------------------------------------------------
    # POST /api/import/upload/
    # ------------------------------------------------------------------
    @action(
        detail=False,
        methods=['post'],
        url_path='upload',
        parser_classes=[MultiPartParser],
        permission_classes=[IsOpsManagerOrAbove],
    )
    def upload(self, request: Request) -> Response:
        file_obj = request.FILES.get('file')
        if not file_obj:
            return Response(
                {'error': 'No file provided. Send a multipart field named "file".'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        source = str(request.data.get('source', 'CSV')).upper()
        if source not in _VALID_SOURCES:
            source = 'CSV'

        # Determine extension
        original_name = file_obj.name or 'import.csv'
        ext = os.path.splitext(original_name)[1].lower() or '.csv'
        if source == 'XLSX' and ext not in ('.xlsx', '.xls'):
            ext = '.xlsx'

        # Create job record first so we have an ID for the temp path
        job = ProductImportJob.objects.create(
            tenant=request.nexus_tenant,
            created_by=request.user,
            file_name=original_name,
            source=source,
            status='UPLOADING',
        )

        tmp_path = f"/tmp/nexus_import_{job.id}{ext}"
        try:
            with open(tmp_path, 'wb') as fh:
                for chunk in file_obj.chunks():
                    fh.write(chunk)
        except OSError as exc:
            job.status = 'FAILED'
            job.error_message = f"Failed to save uploaded file: {exc}"
            job.save(update_fields=['status', 'error_message'])
            return Response(
                {'error': job.error_message},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        # Parse header + preview
        try:
            columns, preview = parse_file(tmp_path, source)
        except Exception as exc:
            job.status = 'FAILED'
            job.error_message = f"Failed to parse file: {exc}"
            job.save(update_fields=['status', 'error_message'])
            os.unlink(tmp_path)
            return Response(
                {'error': job.error_message},
                status=status.HTTP_400_BAD_REQUEST,
            )

        auto_mapping = detect_field_mapping(columns)

        job.file_url = tmp_path
        job.status = 'MAPPING'
        job.detected_columns = columns
        job.preview_rows = preview
        job.field_mapping = auto_mapping
        job.save(update_fields=[
            'file_url', 'status', 'detected_columns', 'preview_rows', 'field_mapping',
        ])

        return Response(
            ProductImportJobSerializer(job).data,
            status=status.HTTP_201_CREATED,
        )

    # ------------------------------------------------------------------
    # POST /api/import/{id}/start/
    # ------------------------------------------------------------------
    @action(
        detail=True,
        methods=['post'],
        url_path='start',
        permission_classes=[IsOpsManagerOrAbove],
    )
    def start(self, request: Request, pk=None) -> Response:
        job = self.get_object()

        if job.status not in ('MAPPING', 'PENDING', 'FAILED'):
            return Response(
                {'error': f"Cannot start job in status '{job.status}'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        field_mapping = request.data.get('field_mapping')
        if field_mapping is not None:
            if not isinstance(field_mapping, dict):
                return Response(
                    {'error': 'field_mapping must be a JSON object.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            job.field_mapping = field_mapping

        job.dry_run = bool(request.data.get('dry_run', job.dry_run))
        job.update_existing = bool(request.data.get('update_existing', job.update_existing))
        job.skip_errors = bool(request.data.get('skip_errors', job.skip_errors))
        job.status = 'PENDING'
        job.save(update_fields=['field_mapping', 'dry_run', 'update_existing', 'skip_errors', 'status'])

        from .tasks import process_import_job
        process_import_job.delay(
            job_id=str(job.id),
            tenant_id=str(job.tenant_id),
            user_id=str(request.user.id),
        )

        return Response(ProductImportJobSerializer(job).data, status=status.HTTP_202_ACCEPTED)

    # ------------------------------------------------------------------
    # GET /api/import/{id}/status/
    # ------------------------------------------------------------------
    @action(detail=True, methods=['get'], url_path='status')
    def job_status(self, request: Request, pk=None) -> Response:
        job = self.get_object()
        return Response(ProductImportJobSerializer(job).data)

    # ------------------------------------------------------------------
    # GET /api/import/template/
    # ------------------------------------------------------------------
    @action(detail=False, methods=['get'], url_path='template')
    def template(self, request: Request) -> Response:
        def _csv_rows():
            yield ','.join(_TEMPLATE_HEADERS) + '\r\n'
            sample = [
                'SKU-001', 'Sample Product', 'A great product', 'Acme',
                '999', '1499', '500', '0.5', '8471', 'ACTIVE', 'Electronics',
                'IN_STOCK', '12', '', '',
            ]
            yield ','.join(sample) + '\r\n'

        response = StreamingHttpResponse(_csv_rows(), content_type='text/csv')
        response['Content-Disposition'] = 'attachment; filename="product_import_template.csv"'
        return response

    # ------------------------------------------------------------------
    # POST /api/import/gtin-lookup/
    # ------------------------------------------------------------------
    @action(
        detail=False,
        methods=['post'],
        url_path='gtin-lookup',
        permission_classes=[IsOpsManagerOrAbove],
    )
    def gtin_lookup_action(self, request: Request) -> Response:
        gtin = str(request.data.get('gtin', '')).strip()
        if not gtin:
            return Response(
                {'error': 'gtin required'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        result = lookup_gtin(gtin)
        if result:
            return Response({'found': True, 'data': result})
        return Response({'found': False})

    # ------------------------------------------------------------------
    # POST /api/import/gtin-bulk/
    # ------------------------------------------------------------------
    @action(
        detail=False,
        methods=['post'],
        url_path='gtin-bulk',
        permission_classes=[IsOpsManagerOrAbove],
    )
    def gtin_bulk(self, request: Request) -> Response:
        gtins = request.data.get('gtins', [])
        if not isinstance(gtins, list):
            return Response(
                {'error': 'gtins must be a JSON array.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not gtins:
            return Response(
                {'error': 'gtins list is empty.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        job = ProductImportJob.objects.create(
            tenant=request.nexus_tenant,
            created_by=request.user,
            source='GTIN',
            status='PROCESSING',
            gtins_json=gtins,
            total_rows=len(gtins),
        )

        from .tasks import process_gtin_bulk_job
        process_gtin_bulk_job.delay(
            job_id=str(job.id),
            tenant_id=str(job.tenant_id),
            user_id=str(request.user.id),
        )

        return Response(
            ProductImportJobSerializer(job).data,
            status=status.HTTP_202_ACCEPTED,
        )


# ---------------------------------------------------------------------------
# Direct GTIN lookup endpoint  GET /api/import/gtin/<gtin>/
# ---------------------------------------------------------------------------

class GTINLookupView(APIView):
    permission_classes = [IsNexusAuthenticated]

    def get(self, request: Request, gtin: str) -> Response:
        gtin = gtin.strip()
        if not gtin:
            return Response(
                {'error': 'GTIN is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        result = lookup_gtin(gtin)
        if result:
            return Response({'found': True, 'data': result})
        return Response({'found': False})
