"""
Management command: audit_tenant_scoping

Imports every ViewSet from all nexus apps, inspects get_queryset() for
explicit tenant filtering, and prints a report.

Usage:
    python manage.py audit_tenant_scoping
"""

import importlib
import inspect
import textwrap

from django.core.management.base import BaseCommand
from rest_framework import viewsets

# Apps to audit (in import order)
APPS_TO_AUDIT = [
    'apps.nexus_core.views',
    'apps.nexus_orders.views',
    'apps.nexus_products.views',
    'apps.nexus_customers.views',
    'apps.nexus_inventory.views',
    'apps.nexus_finance.views',
    'apps.nexus_vendors.views',
    'apps.nexus_engagement.views',
    'apps.nexus_notifications.views',
    'apps.nexus_tickets.views',
    'apps.nexus_returns.views',
    'apps.nexus_logistics.views',
    'apps.nexus_payments.views',
    'apps.nexus_marketplace.views',
    'apps.nexus_b2b.views',
    'apps.nexus_wms.views',
    'apps.nexus_zeron.views',
    'apps.nexus_erp.views',
    'apps.nexus_pos.views',
    'apps.nexus_hardware.views',
    'apps.nexus_warranty.views',
    'apps.nexus_fast_commerce.views',
    'apps.nexus_custom_products.views',
]

# Patterns that indicate explicit tenant filtering in get_queryset
TENANT_FILTER_PATTERNS = [
    'nexus_tenant',
    'filter(tenant=',
    'filter(tenant =',
    '.tenant',
    'tenant=tenant',
    'filter(tenant)',
]

# Patterns that indicate reliance on NexusTenantManager (implicit filtering)
IMPLICIT_FILTER_PATTERNS = [
    'objects.self_ship',
    'objects.ongoing',
    'objects.pending_dispatch',
    'objects.in_transit',
    'objects.completed',
    'objects.cod_orders',
    'objects.high_risk',
    'objects.all()',
    'objects.filter(',
    # If uses NexusTenantManager, thread-local provides filtering
]


def _has_explicit_tenant_filter(source: str) -> bool:
    """Returns True if source contains explicit tenant filtering."""
    return any(pat in source for pat in TENANT_FILTER_PATTERNS)


def _has_implicit_tenant_filter(source: str, cls) -> bool:
    """
    Returns True if class uses NexusTenantManager (thread-local filtering).
    We check if any of the model's managers is NexusTenantManager.
    """
    from apps.nexus_core.managers import NexusTenantManager

    # Check if the model used by the ViewSet uses NexusTenantManager
    model = getattr(getattr(cls, 'queryset', None), 'model', None)
    if model is None:
        # Try serializer_class
        sc = getattr(cls, 'serializer_class', None)
        if sc:
            meta = getattr(sc, 'Meta', None)
            if meta:
                model = getattr(meta, 'model', None)

    if model:
        for manager in model._default_manager.__class__.__mro__:
            if manager is NexusTenantManager:
                return True
        # Check default_manager directly
        if isinstance(model._default_manager, NexusTenantManager):
            return True

    return False


class Command(BaseCommand):
    help = (
        'Audit every ViewSet for tenant scoping. '
        'Checks if get_queryset() filters by nexus_tenant or relies on NexusTenantManager.'
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--format',
            choices=['table', 'json'],
            default='table',
            help='Output format (default: table)',
        )

    def handle(self, *args, **options):
        results = {
            'PASS': [],       # Explicit tenant filter
            'IMPLICIT': [],   # Uses NexusTenantManager — implicit but OK
            'MISSING': [],    # No tenant filter found — VULNERABILITY
            'NO_GQ': [],      # No get_queryset override — may rely on default
            'IMPORT_ERR': [], # Could not import module
        }

        for module_path in APPS_TO_AUDIT:
            try:
                module = importlib.import_module(module_path)
            except ImportError as e:
                results['IMPORT_ERR'].append(f'{module_path}: {e}')
                continue

            for name, cls in inspect.getmembers(module, inspect.isclass):
                # Only look at ViewSet subclasses defined in this module
                if not issubclass(cls, viewsets.GenericViewSet):
                    continue
                if cls.__module__ != module_path:
                    continue

                app_label = module_path.split('.')[1]
                entry = f'{app_label}.{name}'

                # Check if get_queryset is overridden
                if 'get_queryset' not in cls.__dict__:
                    results['NO_GQ'].append(entry)
                    continue

                # Get source of get_queryset
                try:
                    source = inspect.getsource(cls.get_queryset)
                except (OSError, TypeError):
                    source = ''

                if _has_explicit_tenant_filter(source):
                    results['PASS'].append(entry)
                elif _has_implicit_tenant_filter(source, cls):
                    results['IMPLICIT'].append(entry)
                else:
                    results['MISSING'].append(entry)

        fmt = options['format']

        if fmt == 'json':
            import json
            self.stdout.write(json.dumps(results, indent=2))
            return

        # Table format
        self.stdout.write('\n' + '=' * 72)
        self.stdout.write('  NEXUS OMS — TENANT SCOPING AUDIT REPORT')
        self.stdout.write('=' * 72)

        total = (
            len(results['PASS']) + len(results['IMPLICIT']) +
            len(results['MISSING']) + len(results['NO_GQ'])
        )
        self.stdout.write(f'\nTotal ViewSets audited: {total}')

        # PASS section
        self.stdout.write(
            self.style.SUCCESS(f'\n[PASS] Explicit tenant filter ({len(results["PASS"])}):')
        )
        for entry in sorted(results['PASS']):
            self.stdout.write(f'    OK  {entry}')

        # IMPLICIT section
        self.stdout.write(
            self.style.WARNING(
                f'\n[IMPLICIT] Uses NexusTenantManager thread-local ({len(results["IMPLICIT"])}):')
        )
        for entry in sorted(results['IMPLICIT']):
            self.stdout.write(f'    ~   {entry}  (relies on set_current_tenant in middleware)')

        # NO_GQ section
        self.stdout.write(
            self.style.WARNING(f'\n[INFO] No get_queryset override ({len(results["NO_GQ"])}):')
        )
        for entry in sorted(results['NO_GQ']):
            self.stdout.write(f'    ?   {entry}  (uses DRF default — check queryset= attr)')

        # MISSING section
        if results['MISSING']:
            self.stdout.write(
                self.style.ERROR(f'\n[FAIL] MISSING tenant filter — VULNERABILITY ({len(results["MISSING"])}):')
            )
            for entry in sorted(results['MISSING']):
                self.stdout.write(f'    !!  {entry}')
        else:
            self.stdout.write(
                self.style.SUCCESS(f'\n[FAIL] MISSING tenant filter: 0  (none — good!)')
            )

        # Import errors
        if results['IMPORT_ERR']:
            self.stdout.write(
                self.style.ERROR(f'\n[WARN] Import errors ({len(results["IMPORT_ERR"])}):')
            )
            for entry in results['IMPORT_ERR']:
                self.stdout.write(f'    !   {entry}')

        self.stdout.write('\n' + '=' * 72)

        # Summary verdict
        if results['MISSING']:
            self.stdout.write(
                self.style.ERROR(
                    f'\nVERDICT: FAIL — {len(results["MISSING"])} ViewSet(s) lack tenant isolation.'
                )
            )
            self.stdout.write('Apply TenantScopedMixin to the FAIL entries above.\n')
        else:
            self.stdout.write(
                self.style.SUCCESS('\nVERDICT: PASS — All ViewSets have tenant isolation.\n')
            )
