"""
ProductionService — custom product job state machine and vendor dispatch.
"""
import logging
from django.utils import timezone

logger = logging.getLogger(__name__)

VALID_TRANSITIONS = {
    'QUEUED':          'DESIGN_APPROVAL',
    'DESIGN_APPROVAL': 'IN_PRODUCTION',
    'IN_PRODUCTION':   'QC',
    'QC':              'READY',
    'READY':           'DISPATCHED',
}


class ProductionService:

    @classmethod
    def advance(cls, job, new_status: str) -> bool:
        """
        Advance a ProductionJob to `new_status`.
        Enforces state machine transitions.
        Returns True on success, raises ValueError on invalid transition.
        """
        allowed = VALID_TRANSITIONS.get(job.status)
        if new_status != allowed:
            raise ValueError(
                f'Invalid transition: {job.status} → {new_status}. '
                f'Only {job.status} → {allowed} is allowed.'
            )

        update_fields = ['status', 'updated_at']
        job.status = new_status

        if new_status == 'IN_PRODUCTION':
            job.started_at = timezone.now()
            update_fields.append('started_at')
        elif new_status == 'DISPATCHED':
            job.completed_at = timezone.now()
            update_fields.append('completed_at')

        job.save(update_fields=update_fields)
        logger.info('ProductionJob %s → %s', job.id, new_status)
        return True

    @classmethod
    def submit_to_printful(cls, job) -> str:
        """
        Submit job to Printful API.
        Returns Printful order ID on success, empty string on failure.
        """
        import requests

        if not job.vendor or job.vendor.api_type != 'PRINTFUL':
            return ''

        api_key = job.vendor.api_credentials_encrypted
        if not api_key:
            return ''

        headers = {'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}
        payload = {
            'recipient': {
                'name':         'Warehouse',
                'address1':     'TBD',
                'city':         'TBD',
                'state_code':   'MH',
                'country_code': 'IN',
                'zip':          '400001',
            },
            'items': [{
                'variant_id': 1,
                'quantity':   1,
                'files':      [{'type': 'default', 'url': job.design_file_url}],
            }],
        }

        try:
            r = requests.post(
                'https://api.printful.com/orders',
                json=payload, headers=headers, timeout=30,
            )
            r.raise_for_status()
            order_id = str(r.json().get('result', {}).get('id', ''))
            job.customer_spec_json['printful_order_id'] = order_id
            job.save(update_fields=['customer_spec_json', 'updated_at'])
            return order_id
        except Exception as exc:
            logger.error('Printful submission failed for job %s: %s', job.id, exc)
            return ''
