"""
nexus_products async tasks.

on_product_created:
  - Queue RAG indexing so Zeron can answer questions about new products
  - Queue channel inventory push so Shopify/Amazon reflect the new SKU
  - Optionally trigger Zeron product description generation

on_product_updated:
  - Re-index RAG (handles name/description/HSN changes)
  - Re-push channel inventory if price/weight changed
"""
import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def on_product_created(self, product_id: str, tenant_id: str):
    """
    Fired after a new Product is saved.
    1. Index into ChromaDB RAG
    2. Push to active channel inventory rules (qty will be 0 initially, but rule is activated)
    3. Optionally queue Zeron product description generation
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_products.models import Product

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        product = Product.objects.get(id=product_id, tenant=tenant)

        # 1. RAG indexing
        try:
            from apps.nexus_zeron.tasks import index_product_for_rag
            index_product_for_rag.delay(str(product.id), str(tenant.id))
        except ImportError:
            logger.debug('nexus_zeron not available, skipping RAG index')
        except Exception:
            logger.exception('RAG index dispatch failed for product %s', product_id)

        # 2. Channel inventory push (qty 0 for new product — activates the mapping)
        try:
            from apps.nexus_inventory.tasks import push_channel_inventory
            push_channel_inventory.delay(
                tenant_id=str(tenant.id),
                product_id=str(product.id),
            )
        except ImportError:
            logger.debug('nexus_inventory not available, skipping channel push')
        except Exception:
            logger.exception('Channel push dispatch failed for product %s', product_id)

        # 3. Zeron product description generation (only if description is blank)
        if not product.description:
            try:
                from apps.nexus_zeron.tasks import run_zeron_task
                from apps.nexus_zeron.models import ZeronTask
                task = ZeronTask.objects.create(
                    tenant=tenant,
                    task_type='product_description',
                    input_json={
                        'product_name': product.name,
                        'category': str(product.category) if product.category else '',
                        'features': '',
                        'target_audience': 'general consumers',
                        'brand': product.brand or '',
                    },
                    provider='GEMINI',
                    model='gemini-2.0-flash',
                    status='PENDING',
                )
                run_zeron_task.delay(str(task.id))
            except Exception:
                logger.debug('Zeron description generation skipped for %s', product_id)

        logger.info('on_product_created completed for product %s', product_id)

    except Exception as exc:
        logger.exception('on_product_created failed for %s', product_id)
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=3)
def on_product_updated(self, product_id: str, tenant_id: str, changed_fields: list = None):
    """
    Fired after a Product is updated.
    1. Re-index RAG (description/name/HSN may have changed)
    2. Re-push channel inventory if price-related fields changed
    """
    changed_fields = changed_fields or []
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        # Re-index RAG
        try:
            from apps.nexus_zeron.tasks import index_product_for_rag
            index_product_for_rag.delay(product_id, str(tenant.id))
        except Exception:
            pass

        # Re-push channel inventory on price/status change
        price_fields = {'status', 'weight', 'hsn_code'}
        if not changed_fields or price_fields.intersection(changed_fields):
            try:
                from apps.nexus_inventory.tasks import push_channel_inventory
                push_channel_inventory.delay(
                    tenant_id=str(tenant.id),
                    product_id=product_id,
                )
            except Exception:
                pass

        logger.info('on_product_updated completed for product %s', product_id)

    except Exception as exc:
        logger.exception('on_product_updated failed for %s', product_id)
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=2)
def rebuild_product_category_tree(self, tenant_id: str):
    """
    Rebuild the MPTT tree for ProductCategory after bulk imports.
    Safe to call multiple times — MPTT rebuild is idempotent.
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_products.models import ProductCategory

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        ProductCategory.objects.rebuild()
        logger.info('ProductCategory MPTT tree rebuilt for tenant %s', tenant_id)
    except Exception as exc:
        logger.exception('rebuild_product_category_tree failed for %s', tenant_id)
        raise self.retry(exc=exc, countdown=120)
