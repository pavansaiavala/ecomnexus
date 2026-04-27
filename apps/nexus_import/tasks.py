import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=2)
def process_import_job(self, job_id: str, tenant_id: str, user_id: str) -> None:
    """
    Celery task: process a CSV/XLSX product import job.

    Sets job status to PROCESSING on start, then delegates to
    csv_importer.import_products() which handles DONE/FAILED transitions.
    """
    from apps.nexus_import.models import ProductImportJob

    try:
        job = ProductImportJob.objects.get(id=job_id)
    except ProductImportJob.DoesNotExist:
        logger.error("process_import_job: job %s not found", job_id)
        return

    try:
        job.status = 'PROCESSING'
        job.started_at = timezone.now()
        job.save(update_fields=['status', 'started_at'])

        from apps.nexus_import.services.csv_importer import import_products
        import_products(job_id=job_id, tenant_id=tenant_id, user_id=user_id)

    except Exception as exc:
        logger.exception("process_import_job: unhandled error for job %s", job_id)
        try:
            job.status = 'FAILED'
            job.error_message = str(exc)
            job.completed_at = timezone.now()
            job.save(update_fields=['status', 'error_message', 'completed_at'])
        except Exception:
            pass
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=2)
def process_gtin_bulk_job(self, job_id: str, tenant_id: str, user_id: str) -> None:
    """
    Celery task: look up each GTIN in gtins_json, create a Product +
    ProductVariant for each hit, and mark the job DONE/PARTIAL/FAILED.
    """
    from apps.nexus_import.models import ProductImportJob
    from apps.nexus_core.models import Tenant
    from apps.nexus_products.models import Product, ProductVariant, ProductCategory

    try:
        job = ProductImportJob.objects.get(id=job_id)
    except ProductImportJob.DoesNotExist:
        logger.error("process_gtin_bulk_job: job %s not found", job_id)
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
    gtins = list(job.gtins_json or [])
    job.total_rows = len(gtins)
    job.save(update_fields=['status', 'started_at', 'total_rows'])

    from apps.nexus_import.services.gtin_lookup import lookup_gtin
    from apps.nexus_core.models import User as NexusUser

    user = NexusUser.objects.filter(id=user_id).first()

    created = 0
    updated = 0
    error_count = 0
    errors: list[dict] = []

    for row_num, gtin in enumerate(gtins, start=1):
        gtin = str(gtin).strip()
        try:
            data = lookup_gtin(gtin)
            if not data:
                errors.append({
                    'row': row_num,
                    'field': 'gtin',
                    'error': f"GTIN {gtin} not found in any lookup source",
                    'data': {'gtin': gtin},
                })
                error_count += 1
                continue

            name = data.get('name', '').strip()
            if not name:
                errors.append({
                    'row': row_num,
                    'field': 'name',
                    'error': f"No product name returned for GTIN {gtin}",
                    'data': {'gtin': gtin},
                })
                error_count += 1
                continue

            # Resolve category
            category = None
            category_name = data.get('category', '').strip()
            if category_name:
                from django.utils.text import slugify
                category, _ = ProductCategory.objects.get_or_create(
                    tenant=tenant,
                    name=category_name,
                    defaults={
                        'slug': _unique_slug(category_name, tenant),
                        'parent': None,
                    },
                )

            # Use GTIN as SKU for bulk imports
            sku = gtin

            product_defaults = {
                'name': name,
                'description': data.get('description', ''),
                'category': category,
                'brand': data.get('brand', ''),
                'status': 'DRAFT',
                'warranty_months': 0,
            }

            product, product_created = Product.objects.get_or_create(
                tenant=tenant,
                sku=sku,
                defaults={**product_defaults, 'created_by': user},
            )
            if not product_created:
                for field, value in product_defaults.items():
                    setattr(product, field, value)
                product.save(update_fields=list(product_defaults.keys()))

            variant_defaults = {
                'price': 0,
                'stock_status': 'IN_STOCK',
                'attributes_json': {},
            }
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
                variant.product = product
                for field, value in variant_defaults.items():
                    setattr(variant, field, value)
                variant.save(update_fields=list(variant_defaults.keys()) + ['product'])

            if product_created:
                created += 1
            else:
                updated += 1

        except Exception as exc:
            logger.warning(
                "process_gtin_bulk_job: error on GTIN %s (row %d): %s",
                gtin, row_num, exc,
            )
            errors.append({
                'row': row_num,
                'field': '',
                'error': str(exc),
                'data': {'gtin': gtin},
            })
            error_count += 1

        job.processed_rows = row_num
        job.created_rows = created
        job.updated_rows = updated
        job.error_rows = error_count
        job.errors_json = errors
        job.save(update_fields=[
            'processed_rows', 'created_rows', 'updated_rows',
            'error_rows', 'errors_json',
        ])

    if error_count > 0 and (created + updated) > 0:
        job.status = 'PARTIAL'
    elif error_count > 0 and (created + updated) == 0:
        job.status = 'FAILED'
    else:
        job.status = 'DONE'

    job.completed_at = timezone.now()
    job.save(update_fields=['status', 'completed_at'])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _unique_slug(name: str, tenant) -> str:
    from apps.nexus_products.models import ProductCategory
    from django.utils.text import slugify

    base = slugify(name) or 'category'
    slug = base
    counter = 1
    while ProductCategory.objects.filter(tenant=tenant, slug=slug).exists():
        slug = f"{base}-{counter}"
        counter += 1
    return slug
