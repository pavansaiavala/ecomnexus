"""
CSV / XLSX parsing and product import service.

parse_file()         — read a CSV or XLSX and return (columns, first_5_rows)
detect_field_mapping() — auto-map column headers to model fields
import_products()    — main import routine (called from Celery task)
"""
import csv
import io
import logging
import uuid
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Field-mapping auto-detection
# ---------------------------------------------------------------------------

# Maps common CSV column name variants → canonical model field name
_COLUMN_ALIASES: dict[str, str] = {
    'name': 'name',
    'title': 'name',
    'product_name': 'name',
    'product name': 'name',
    'sku': 'sku',
    'description': 'description',
    'desc': 'description',
    'body': 'description',
    'body_html': 'description',
    'brand': 'brand',
    'vendor': 'brand',
    'price': 'price',
    'regular_price': 'price',
    'regular price': 'price',
    'sale_price': 'compare_price',
    'sale price': 'compare_price',
    'compare_price': 'compare_price',
    'compare at price': 'compare_price',
    'compare_at_price': 'compare_price',
    'cost': 'cost_price',
    'cost_price': 'cost_price',
    'cost price': 'cost_price',
    'weight': 'weight',
    'status': 'status',
    'published': 'status',
    'category': 'category',
    'type': 'category',
    'product_type': 'category',
    'hsn': 'hsn_code',
    'hsn_code': 'hsn_code',
    'hsn code': 'hsn_code',
    'barcode': 'gtin',
    'gtin': 'gtin',
    'ean': 'gtin',
    'upc': 'gtin',
    'stock_status': 'stock_status',
    'stock status': 'stock_status',
    'inventory': 'stock_status',
    'warranty': 'warranty_months',
    'warranty_months': 'warranty_months',
    'tags': 'tags',   # recognised but intentionally ignored during import
    'attributes': 'attributes',
    'variant_attributes': 'attributes',
}


def detect_field_mapping(columns: list[str]) -> dict[str, str]:
    """
    Return {csv_column: model_field} based on fuzzy alias matching.
    Columns that do not match any known alias are omitted.
    """
    mapping: dict[str, str] = {}
    for col in columns:
        normalised = col.strip().lower().replace(' ', '_')
        # exact alias lookup
        if normalised in _COLUMN_ALIASES:
            mapping[col] = _COLUMN_ALIASES[normalised]
            continue
        # try with spaces replaced by underscores removed
        slug_col = col.strip().lower().replace('-', '_').replace(' ', '_')
        if slug_col in _COLUMN_ALIASES:
            mapping[col] = _COLUMN_ALIASES[slug_col]
    return mapping


# ---------------------------------------------------------------------------
# File parsing
# ---------------------------------------------------------------------------

def parse_file(file_path: str, source: str) -> tuple[list[str], list[dict]]:
    """
    Read a CSV or XLSX file and return (column_names, first_5_rows_as_dicts).

    *source* can be 'XLSX' to force XLSX parsing; anything else tries CSV.
    Auto-detects CSV delimiter using csv.Sniffer.
    """
    if source == 'XLSX' or file_path.lower().endswith('.xlsx'):
        return _parse_xlsx(file_path)
    return _parse_csv(file_path)


def _parse_csv(file_path: str) -> tuple[list[str], list[dict]]:
    with open(file_path, 'r', encoding='utf-8-sig', errors='replace') as fh:
        sample = fh.read(8192)
        fh.seek(0)
        try:
            dialect = csv.Sniffer().sniff(sample)
        except csv.Error:
            dialect = csv.excel
        reader = csv.DictReader(fh, dialect=dialect)
        columns: list[str] = list(reader.fieldnames or [])
        preview: list[dict] = []
        for row in reader:
            preview.append(dict(row))
            if len(preview) >= 5:
                break
    return columns, preview


def _parse_xlsx(file_path: str) -> tuple[list[str], list[dict]]:
    try:
        import openpyxl
    except ImportError as exc:
        raise ImportError(
            "openpyxl is required to process XLSX files. "
            "Add it to requirements: pip install openpyxl"
        ) from exc

    wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)

    header_row = next(rows_iter, None)
    if not header_row:
        return [], []

    columns: list[str] = [str(c).strip() if c is not None else '' for c in header_row]
    preview: list[dict] = []
    for row in rows_iter:
        row_dict: dict[str, str] = {}
        for col, val in zip(columns, row):
            row_dict[col] = '' if val is None else str(val)
        preview.append(row_dict)
        if len(preview) >= 5:
            break

    wb.close()
    return columns, preview


# ---------------------------------------------------------------------------
# Price helpers
# ---------------------------------------------------------------------------

def _to_paise(value: str) -> int | None:
    """Convert a price string (e.g. '199' or '199.99') to integer paise."""
    if not value:
        return None
    try:
        return int(Decimal(str(value).strip().replace(',', '')) * 100)
    except (InvalidOperation, ValueError):
        return None


# ---------------------------------------------------------------------------
# Main import routine
# ---------------------------------------------------------------------------

def import_products(job_id: str, tenant_id: str, user_id: str) -> None:
    """
    Core import routine.  Called by the Celery task.

    Loads the job from the DB, reads the source file, applies field_mapping,
    and creates/updates Product + ProductVariant records row by row.
    Supports dry_run (all DB writes are rolled back at the end).
    """
    from apps.nexus_import.models import ProductImportJob
    from apps.nexus_core.models import Tenant
    from apps.nexus_products.models import Product, ProductVariant, ProductCategory

    try:
        job = ProductImportJob.objects.get(id=job_id)
    except ProductImportJob.DoesNotExist:
        logger.error("import_products: job %s not found", job_id)
        return

    try:
        tenant = Tenant.objects.get(id=tenant_id)
    except Tenant.DoesNotExist:
        job.status = 'FAILED'
        job.error_message = f"Tenant {tenant_id} not found"
        job.save(update_fields=['status', 'error_message'])
        return

    job.status = 'PROCESSING'
    job.started_at = timezone.now()
    job.save(update_fields=['status', 'started_at'])

    errors: list[dict] = []
    created = 0
    updated = 0
    skipped = 0
    error_count = 0

    def _do_import():
        nonlocal created, updated, skipped, error_count

        # --- read file ---
        try:
            columns, _ = parse_file(job.file_url, job.source)
        except Exception as exc:
            raise RuntimeError(f"Failed to parse file: {exc}") from exc

        mapping: dict[str, str] = job.field_mapping or {}

        # Open full file for all rows
        if job.source == 'XLSX' or job.file_url.lower().endswith('.xlsx'):
            all_rows = _read_all_xlsx(job.file_url)
        else:
            all_rows = _read_all_csv(job.file_url)

        job.total_rows = len(all_rows)
        job.save(update_fields=['total_rows'])

        for row_num, raw_row in enumerate(all_rows, start=1):
            try:
                _import_row(
                    row_num=row_num,
                    raw_row=raw_row,
                    mapping=mapping,
                    tenant=tenant,
                    user_id=user_id,
                    update_existing=job.update_existing,
                    errors=errors,
                )
                # Determine if row was created or updated by checking the
                # return value (we use a mutable list trick)
                created += _row_result.get('created', 0)
                updated += _row_result.get('updated', 0)
            except _RowError as exc:
                error_count += 1
                errors.append({
                    'row': row_num,
                    'field': exc.field,
                    'error': exc.message,
                    'data': raw_row,
                })
                if not job.skip_errors:
                    raise RuntimeError(f"Row {row_num} error (skip_errors=False): {exc.message}")
            except Exception as exc:
                error_count += 1
                errors.append({
                    'row': row_num,
                    'field': '',
                    'error': str(exc),
                    'data': raw_row,
                })
                logger.warning("import_products: row %d error: %s", row_num, exc)
                if not job.skip_errors:
                    raise

            job.processed_rows = row_num
            job.created_rows = created
            job.updated_rows = updated
            job.error_rows = error_count
            job.errors_json = errors
            job.save(update_fields=[
                'processed_rows', 'created_rows', 'updated_rows',
                'error_rows', 'errors_json',
            ])

    # Shared mutable dict to return per-row result from inner function
    _row_result: dict[str, int] = {}

    def _import_row(
        row_num: int,
        raw_row: dict,
        mapping: dict[str, str],
        tenant,
        user_id: str,
        update_existing: bool,
        errors: list,
    ) -> None:
        from apps.nexus_core.models import User
        from apps.nexus_import.services.gtin_lookup import lookup_gtin

        _row_result.clear()
        _row_result['created'] = 0
        _row_result['updated'] = 0

        # Build normalised field dict using the mapping
        fields: dict[str, str] = {}
        for csv_col, model_field in mapping.items():
            raw_val = raw_row.get(csv_col, '')
            if raw_val is None:
                raw_val = ''
            fields[model_field] = str(raw_val).strip()

        # Validate required SKU
        sku = fields.get('sku', '').strip()
        if not sku:
            raise _RowError('sku', 'SKU is required')

        name = fields.get('name', '').strip()

        # GTIN enrichment — fill in any missing product fields
        gtin = fields.get('gtin', '').strip()
        if gtin:
            enriched = lookup_gtin(gtin)
            if enriched:
                if not name:
                    name = enriched.get('name', '')
                if not fields.get('brand'):
                    fields['brand'] = enriched.get('brand', '')
                if not fields.get('description'):
                    fields['description'] = enriched.get('description', '')
                if not fields.get('category'):
                    fields['category'] = enriched.get('category', '')

        if not name:
            raise _RowError('name', 'Product name is required')

        # Resolve category
        category = None
        category_name = fields.get('category', '').strip()
        if category_name:
            category, _ = ProductCategory.objects.get_or_create(
                tenant=tenant,
                name=category_name,
                defaults={
                    'slug': _unique_slug(category_name, tenant),
                    'parent': None,
                },
            )

        # Price fields (CSV value in rupees → paise)
        price_paise = _to_paise(fields.get('price', '')) or 0
        compare_price_paise = _to_paise(fields.get('compare_price', ''))
        cost_price_paise = _to_paise(fields.get('cost_price', ''))

        # Weight
        weight = None
        weight_str = fields.get('weight', '').strip()
        if weight_str:
            try:
                weight = Decimal(weight_str.replace(',', ''))
            except InvalidOperation:
                pass

        # Status
        raw_status = fields.get('status', 'DRAFT').strip().upper()
        valid_statuses = {'DRAFT', 'ACTIVE', 'ARCHIVED', 'OUT_OF_STOCK'}
        if raw_status not in valid_statuses:
            # WooCommerce publishes as 'publish'
            if raw_status in ('PUBLISH', 'TRUE', '1', 'YES'):
                raw_status = 'ACTIVE'
            else:
                raw_status = 'DRAFT'

        # Stock status
        raw_stock = fields.get('stock_status', 'IN_STOCK').strip().upper()
        valid_stock = {'IN_STOCK', 'OUT_OF_STOCK', 'LOW_STOCK', 'DISCONTINUED'}
        if raw_stock not in valid_stock:
            raw_stock = 'IN_STOCK'

        # Warranty months
        warranty_months = 0
        warranty_str = fields.get('warranty_months', '').strip()
        if warranty_str:
            try:
                warranty_months = int(float(warranty_str))
            except (ValueError, TypeError):
                pass

        # HSN code
        hsn_code = fields.get('hsn_code', '').strip()
        brand = fields.get('brand', '').strip()
        description = fields.get('description', '').strip()

        user = None
        if user_id:
            from apps.nexus_core.models import User as NexusUser
            user = NexusUser.objects.filter(id=user_id).first()

        # Create or update Product
        product_defaults = {
            'name': name,
            'description': description,
            'category': category,
            'brand': brand,
            'weight': weight,
            'status': raw_status,
            'hsn_code': hsn_code,
            'warranty_months': warranty_months,
        }

        if update_existing:
            product, product_created = Product.objects.get_or_create(
                tenant=tenant,
                sku=sku,
                defaults={**product_defaults, 'created_by': user},
            )
            if not product_created:
                # Update mutable fields
                for field, value in product_defaults.items():
                    setattr(product, field, value)
                product.save(update_fields=list(product_defaults.keys()))
        else:
            product = Product.objects.create(
                tenant=tenant,
                sku=sku,
                created_by=user,
                **product_defaults,
            )
            product_created = True

        if product_created:
            _row_result['created'] = 1
        else:
            _row_result['updated'] = 1

        # Create or update default ProductVariant
        variant_defaults = {
            'price': price_paise,
            'compare_price': compare_price_paise,
            'cost_price': cost_price_paise,
            'stock_status': raw_stock,
            'attributes_json': {},
        }

        if update_existing:
            variant, variant_created = ProductVariant.objects.get_or_create(
                tenant=tenant,
                sku=sku,
                defaults={
                    'product': product,
                    'created_by': user,
                    **variant_defaults,
                },
            )
            if not variant_created:
                for field, value in variant_defaults.items():
                    setattr(variant, field, value)
                variant.product = product
                variant.save(update_fields=list(variant_defaults.keys()) + ['product'])
        else:
            ProductVariant.objects.create(
                tenant=tenant,
                sku=sku,
                product=product,
                created_by=user,
                **variant_defaults,
            )

    # --- Run with optional dry_run rollback ---
    try:
        if job.dry_run:
            try:
                with transaction.atomic():
                    _do_import()
                    raise _DryRunRollback()
            except _DryRunRollback:
                pass
        else:
            _do_import()
    except RuntimeError as exc:
        job.status = 'FAILED'
        job.error_message = str(exc)
        job.completed_at = timezone.now()
        job.save(update_fields=['status', 'error_message', 'completed_at'])
        return
    except Exception as exc:
        logger.exception("import_products: unexpected error in job %s", job_id)
        job.status = 'FAILED'
        job.error_message = f"Unexpected error: {exc}"
        job.completed_at = timezone.now()
        job.save(update_fields=['status', 'error_message', 'completed_at'])
        return

    if error_count > 0 and (created + updated) > 0:
        job.status = 'PARTIAL'
    elif error_count > 0 and (created + updated) == 0:
        job.status = 'FAILED'
    else:
        job.status = 'DONE'

    job.completed_at = timezone.now()
    job.save(update_fields=['status', 'completed_at'])


# ---------------------------------------------------------------------------
# Full-file readers (all rows)
# ---------------------------------------------------------------------------

def _read_all_csv(file_path: str) -> list[dict]:
    with open(file_path, 'r', encoding='utf-8-sig', errors='replace') as fh:
        sample = fh.read(8192)
        fh.seek(0)
        try:
            dialect = csv.Sniffer().sniff(sample)
        except csv.Error:
            dialect = csv.excel
        reader = csv.DictReader(fh, dialect=dialect)
        return [dict(row) for row in reader]


def _read_all_xlsx(file_path: str) -> list[dict]:
    try:
        import openpyxl
    except ImportError as exc:
        raise ImportError("openpyxl is required to process XLSX files") from exc

    wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    header_row = next(rows_iter, None)
    if not header_row:
        wb.close()
        return []
    columns = [str(c).strip() if c is not None else '' for c in header_row]
    result: list[dict] = []
    for row in rows_iter:
        row_dict: dict[str, str] = {}
        for col, val in zip(columns, row):
            row_dict[col] = '' if val is None else str(val)
        result.append(row_dict)
    wb.close()
    return result


# ---------------------------------------------------------------------------
# Internal helpers / exceptions
# ---------------------------------------------------------------------------

class _RowError(Exception):
    def __init__(self, field: str, message: str):
        super().__init__(message)
        self.field = field
        self.message = message


class _DryRunRollback(Exception):
    """Sentinel to trigger atomic rollback for dry-run mode."""


def _unique_slug(name: str, tenant) -> str:
    """Generate a slug that is unique for this tenant's ProductCategory table."""
    from apps.nexus_products.models import ProductCategory
    base = slugify(name) or 'category'
    slug = base
    counter = 1
    while ProductCategory.objects.filter(tenant=tenant, slug=slug).exists():
        slug = f"{base}-{counter}"
        counter += 1
    return slug
