import logging
from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def advance_production_job(self, job_id: str, tenant_id: str, new_status: str):
    """
    Advance a ProductionJob through its state machine.
    Valid transitions: QUEUED→DESIGN_APPROVAL→IN_PRODUCTION→QC→READY→DISPATCHED
    """
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_custom_products.models import ProductionJob
        from apps.nexus_custom_products.services.production_service import ProductionService

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        job = ProductionJob.objects.get(id=job_id, tenant=tenant)

        ProductionService.advance(job, new_status)

    except Exception as exc:
        logger.exception('advance_production_job failed: %s → %s', job_id, new_status)
        raise self.retry(exc=exc, countdown=60)


@shared_task(bind=True, max_retries=2)
def submit_to_printful(self, job_id: str, tenant_id: str):
    """
    Submit a ProductionJob to Printful API.
    Uses PrintVendor.api_credentials_encrypted for auth.
    """
    import requests
    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_custom_products.models import ProductionJob

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)
        job = ProductionJob.objects.select_related('vendor').get(id=job_id, tenant=tenant)

        if not job.vendor or job.vendor.api_type != 'PRINTFUL':
            logger.warning('ProductionJob %s has no Printful vendor', job_id)
            return

        api_key = job.vendor.api_credentials_encrypted  # Phase 17 assumes plaintext for now
        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        payload = {
            'recipient': {'name': 'Warehouse', 'address1': 'TBD', 'city': 'TBD',
                          'state_code': 'MH', 'country_code': 'IN', 'zip': '400001'},
            'items': [{'variant_id': 1, 'quantity': 1, 'files': [
                {'type': 'default', 'url': job.design_file_url}
            ]}],
        }
        r = requests.post('https://api.printful.com/orders', json=payload, headers=headers, timeout=30)
        r.raise_for_status()
        external_id = r.json().get('result', {}).get('id', '')
        job.customer_spec_json['printful_order_id'] = external_id
        job.save(update_fields=['customer_spec_json', 'updated_at'])
        logger.info('ProductionJob %s submitted to Printful: %s', job_id, external_id)

    except Exception as exc:
        logger.exception('submit_to_printful failed for %s', job_id)
        raise self.retry(exc=exc, countdown=300)
