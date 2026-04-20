"""
python manage.py review_hsn_queue [--tenant <schema>] [--accept-all-above=0.95]

Lists all Products that have been AI-classified but still require a human
decision — i.e. no manual `hsn_code` was set and the AI suggestion came in
below the auto-accept threshold (0.85 by default).

Row format (tab-separated):
    sku  name  suggested_hsn  confidence  reasoning

Options
-------
  --tenant <schema>           Limit to a specific tenant (default: all active)
  --accept-all-above <float>  Batch-promote `suggested_hsn_code` →
                              `hsn_code` for every row whose latest AI
                              confidence meets/exceeds this threshold.
  --limit <int>               Cap the number of rows printed (default: 500).

Idempotent: rerunning the command with `--accept-all-above` has no effect
once the suggestions have been promoted, because those products then have
a non-blank `hsn_code` and drop out of the queue.
"""
from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django.utils import timezone


class Command(BaseCommand):
    help = 'List AI-classified HSN suggestions pending human review (and optionally batch-accept).'

    def add_arguments(self, parser):
        parser.add_argument('--tenant', type=str, default='', help='Tenant schema_name (optional)')
        parser.add_argument(
            '--accept-all-above', type=float, default=None,
            help='Auto-accept suggestions with confidence >= this value (0-1).',
        )
        parser.add_argument('--limit', type=int, default=500)

    def handle(self, *args, **options):
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import AIDecisionLog, Tenant
        from apps.nexus_products.models import Product

        schema = (options.get('tenant') or '').strip()
        accept_threshold = options.get('accept_all_above')
        limit = max(1, int(options.get('limit') or 500))

        if accept_threshold is not None and not (0.0 <= accept_threshold <= 1.0):
            raise CommandError('--accept-all-above must be between 0 and 1')

        if schema:
            tenants = list(Tenant.objects.filter(schema_name=schema, is_active=True))
            if not tenants:
                raise CommandError(f'Tenant with schema {schema!r} not found or inactive')
        else:
            tenants = list(Tenant.objects.filter(is_active=True))

        total_printed = 0
        total_accepted = 0

        for tenant in tenants:
            # The NexusTenantManager auto-filters by the thread-local tenant;
            # set it before querying so soft-delete + tenant-scoping apply.
            set_current_tenant(tenant)

            # Pending = no manual HSN yet AND we have an AI suggestion on file.
            pending_qs = Product.objects.filter(
                tenant=tenant,
                is_deleted=False,
            ).filter(
                Q(hsn_code='') | Q(hsn_code__isnull=True),
            ).exclude(suggested_hsn_code='').order_by('-hsn_classified_at')[:limit]

            pending = list(pending_qs)
            if not pending:
                continue

            self.stdout.write('')
            self.stdout.write(self.style.MIGRATE_HEADING(
                f'=== Tenant: {tenant.name} ({tenant.schema_name}) — '
                f'{len(pending)} pending HSN reviews ==='
            ))
            self.stdout.write('SKU\tNAME\tSUGGESTED_HSN\tCONFIDENCE\tREASONING')

            # Pull the most-recent AI decision log per product in one query
            # so we can display the confidence + reasoning in the table.
            skus = [p.sku for p in pending]
            logs = (
                AIDecisionLog.objects
                .filter(tenant=tenant, feature='hsn_classify',
                        input__sku__in=skus, human_override=False)
                .order_by('-called_at')
                .values('input', 'output', 'confidence')
            )

            # Keep the newest log per SKU.
            latest_by_sku: dict[str, dict] = {}
            for row in logs:
                sku = (row.get('input') or {}).get('sku')
                if sku and sku not in latest_by_sku:
                    latest_by_sku[sku] = row

            to_accept_ids: list = []
            for product in pending:
                log = latest_by_sku.get(product.sku, {})
                out = log.get('output') or {}
                conf = log.get('confidence')
                try:
                    conf_val = float(conf) if conf is not None else None
                except (TypeError, ValueError):
                    conf_val = None
                reasoning = str(out.get('reasoning') or '')[:120]
                conf_str = f'{conf_val:.2f}' if conf_val is not None else '?'

                self.stdout.write(
                    f'{product.sku}\t{product.name[:40]}\t'
                    f'{product.suggested_hsn_code}\t{conf_str}\t{reasoning}'
                )
                total_printed += 1

                if (
                    accept_threshold is not None
                    and conf_val is not None
                    and conf_val >= accept_threshold
                ):
                    to_accept_ids.append(product.id)

            # Idempotent batch-accept: sets hsn_code = suggested_hsn_code
            # only for rows currently empty, and logs how many it touched.
            if to_accept_ids:
                now = timezone.now()
                touched = 0
                for product in Product.objects.filter(id__in=to_accept_ids, hsn_code=''):
                    if not product.suggested_hsn_code:
                        continue
                    product.hsn_code = product.suggested_hsn_code
                    product.hsn_classified_at = now
                    product.save(update_fields=['hsn_code', 'hsn_classified_at', 'updated_at'])
                    touched += 1
                total_accepted += touched
                self.stdout.write(self.style.SUCCESS(
                    f'  → Auto-accepted {touched} products at confidence >= {accept_threshold}'
                ))

        self.stdout.write('')
        self.stdout.write(self.style.SUCCESS(
            f'Done. Printed {total_printed} pending rows; auto-accepted {total_accepted}.'
        ))
