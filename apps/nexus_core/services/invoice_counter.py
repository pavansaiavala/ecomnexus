"""
Atomic Invoice Number Generation Service.

Uses PostgreSQL SELECT FOR UPDATE to ensure unique sequential numbers
per tenant per month.

Pattern: INV-{YYYY}-{MM}-{seq:06d}
Example: INV-2026-04-000001
"""

import logging
from datetime import datetime

from django.db import connection
from django.utils import timezone

logger = logging.getLogger(__name__)


class InvoiceNumberService:
    """
    Generates atomic, sequential invoice numbers per tenant/month.
    """

    @classmethod
    def next_invoice_number(
        cls,
        tenant,
        prefix: str = 'INV',
        year: int = None,
        month: int = None,
    ) -> str:
        """
        Generate next invoice number for tenant.

        Args:
            tenant: Tenant instance
            prefix: Invoice prefix (default: 'INV')
            year: Override year (default: current)
            month: Override month (default: current)

        Returns:
            Invoice number string (e.g., 'INV-2026-04-000001')
        """
        from apps.nexus_core.models import InvoiceCounter
        from apps.nexus_core.managers import set_current_tenant

        now = timezone.now()
        year = year or now.year
        month = month or now.month

        set_current_tenant(tenant)

        # Atomic increment using SELECT FOR UPDATE
        with connection.cursor() as cursor:
            cursor.execute(
                '''
                SELECT last_sequence FROM nexus_core_invoicecounter
                WHERE tenant_id = %s AND year = %s AND month = %s
                FOR UPDATE SKIP LOCKED
                ''',
                [str(tenant.id), year, month]
            )
            row = cursor.fetchone()

            if row:
                seq = row[0] + 1
                cursor.execute(
                    '''
                    UPDATE nexus_core_invoicecounter
                    SET last_sequence = %s
                    WHERE tenant_id = %s AND year = %s AND month = %s
                    ''',
                    [seq, str(tenant.id), year, month]
                )
            else:
                seq = 1
                cursor.execute(
                    '''
                    INSERT INTO nexus_core_invoicecounter
                    (tenant_id, year, month, last_sequence)
                    VALUES (%s, %s, %s, %s)
                    ''',
                    [str(tenant.id), year, month, seq]
                )

        invoice_number = f'{prefix}-{year}-{month:02d}-{seq:06d}'
        logger.debug(
            'Generated invoice number: %s for tenant %s',
            invoice_number, tenant.id
        )

        return invoice_number

    @classmethod
    def reset_counter(cls, tenant, year: int, month: int):
        """
        Reset counter for a specific tenant/year/month (admin only).
        """
        from apps.nexus_core.models import InvoiceCounter
        from apps.nexus_core.managers import set_current_tenant

        set_current_tenant(tenant)
        InvoiceCounter.objects.filter(
            tenant=tenant,
            year=year,
            month=month,
        ).delete()
        logger.warning(
            'Reset invoice counter for %s %04d-%02d',
            tenant.id, year, month
        )
