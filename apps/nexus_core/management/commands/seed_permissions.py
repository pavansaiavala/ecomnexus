"""
Management command to seed Permission and RolePermission records for all tenants.
Run after every deployment that adds new modules or actions.

Usage: python manage.py seed_permissions
Usage: python manage.py seed_permissions --tenant myschema
Usage: python manage.py seed_permissions --dry-run
"""
from django.core.management.base import BaseCommand


# Full permission matrix: list of (module, resource, action, description)
PERMISSIONS = [
    # Orders
    ('orders', 'order', 'read', 'View orders'),
    ('orders', 'order', 'create', 'Create orders manually'),
    ('orders', 'order', 'update', 'Update order details'),
    ('orders', 'order', 'delete', 'Cancel orders'),
    ('orders', 'order', 'export', 'Export orders CSV'),
    ('orders', 'order', 'approve', 'Approve held orders'),
    ('orders', 'bulk_operation', 'create', 'Execute bulk order operations'),
    # Inventory
    ('inventory', 'product', 'read', 'View products'),
    ('inventory', 'product', 'create', 'Create products'),
    ('inventory', 'product', 'update', 'Update products'),
    ('inventory', 'product', 'delete', 'Archive products'),
    ('inventory', 'stock', 'read', 'View stock levels'),
    ('inventory', 'stock', 'update', 'Adjust stock manually'),
    ('inventory', 'stock', 'export', 'Export stock report'),
    # WMS
    ('wms', 'pick_task', 'read', 'View pick tasks'),
    ('wms', 'pick_task', 'update', 'Update pick task status'),
    ('wms', 'cycle_count', 'create', 'Initiate cycle count'),
    ('wms', 'bin', 'configure', 'Configure warehouse bins'),
    # Logistics
    ('logistics', 'shipment', 'read', 'View shipments'),
    ('logistics', 'shipment', 'create', 'Generate AWB'),
    ('logistics', 'carrier', 'configure', 'Configure carriers'),
    ('logistics', 'manifest', 'create', 'Create manifests'),
    # Returns
    ('returns', 'return_request', 'read', 'View returns'),
    ('returns', 'return_request', 'approve', 'Approve/reject returns'),
    ('returns', 'return_request', 'update', 'Update return status'),
    # Payments
    ('payments', 'payment', 'read', 'View payments'),
    ('payments', 'refund', 'create', 'Initiate refunds'),
    ('payments', 'reconciliation', 'read', 'View reconciliation'),
    ('payments', 'reconciliation', 'update', 'Update reconciliation'),
    # Customers
    ('customers', 'customer', 'read', 'View customers'),
    ('customers', 'customer', 'update', 'Update customer details'),
    ('customers', 'customer', 'export', 'Export customer data'),
    # Settings
    ('settings', 'tenant_settings', 'read', 'View settings'),
    ('settings', 'tenant_settings', 'update', 'Update settings'),
    ('settings', 'workflow_rule', 'configure', 'Configure workflow rules'),
    # Users
    ('users', 'user', 'read', 'View users'),
    ('users', 'user', 'create', 'Create/invite users'),
    ('users', 'user', 'update', 'Update users'),
    ('users', 'role_permission', 'configure', 'Configure role permissions'),
    # Reports
    ('reports', 'report', 'read', 'View reports'),
    ('reports', 'report', 'export', 'Export reports'),
    # Audit Logs
    ('audit_logs', 'audit_log', 'read', 'View audit logs'),
    ('audit_logs', 'audit_log', 'export', 'Export audit logs'),
    # Finance
    ('finance', 'invoice', 'read', 'View invoices'),
    ('finance', 'invoice', 'export', 'Export invoices'),
    # Security
    ('security', 'security_alert', 'read', 'View security alerts'),
    ('security', 'security_alert', 'update', 'Resolve security alerts'),
    # API Keys
    ('api_keys', 'api_key', 'read', 'View API keys'),
    ('api_keys', 'api_key', 'create', 'Create API keys'),
    ('api_keys', 'api_key', 'delete', 'Revoke API keys'),
    # Plugins
    ('plugins', 'plugin', 'configure', 'Configure plugins'),
    # Zeron AI
    ('zeron', 'zeron_task', 'read', 'View AI task logs'),
    ('zeron', 'zeron_prompt', 'configure', 'Configure AI prompts'),
]


# Role → permission codenames mapping
# Roles that should get each permission (OWNER gets everything implicitly)
ROLE_GRANTS = {
    'OWNER': ['*'],         # wildcard — gets all permissions
    'SUPER_ADMIN': ['*'],   # wildcard — gets all permissions
    'OPS_MANAGER': [
        'orders.*', 'inventory.*', 'wms.*', 'logistics.*',
        'returns.*', 'customers.customer.read', 'customers.customer.update',
        'reports.report.read', 'reports.report.export',
        'audit_logs.audit_log.read',
        'finance.invoice.read',
        'zeron.zeron_task.read',
    ],
    'FINANCE_MANAGER': [
        'orders.order.read', 'orders.order.export',
        'payments.*', 'finance.*',
        'reports.report.read', 'reports.report.export',
        'customers.customer.read',
        'audit_logs.audit_log.read', 'audit_logs.audit_log.export',
    ],
    'WAREHOUSE_OPERATOR': [
        'orders.order.read', 'orders.order.update',
        'inventory.product.read', 'inventory.stock.read', 'inventory.stock.update',
        'wms.pick_task.read', 'wms.pick_task.update',
        'wms.cycle_count.create',
        'logistics.shipment.read', 'logistics.shipment.create',
        'logistics.manifest.create',
        'returns.return_request.read', 'returns.return_request.update',
    ],
    'CSR': [
        'orders.order.read', 'orders.order.approve',
        'customers.customer.read', 'customers.customer.update',
        'returns.return_request.read', 'returns.return_request.approve',
        'logistics.shipment.read',
    ],
    'MARKETING': [
        'customers.customer.read', 'customers.customer.export',
        'reports.report.read', 'reports.report.export',
    ],
    'IT_ADMIN': [
        'settings.*', 'users.*', 'api_keys.*', 'plugins.*',
        'security.*', 'audit_logs.*',
        'zeron.*',
    ],
    'READ_ONLY': [
        'orders.order.read', 'inventory.product.read', 'inventory.stock.read',
        'logistics.shipment.read', 'customers.customer.read',
        'returns.return_request.read', 'payments.payment.read',
        'reports.report.read',
    ],
}


class Command(BaseCommand):
    help = 'Seed Permission and RolePermission records for all tenants'

    def add_arguments(self, parser):
        parser.add_argument('--tenant', type=str, help='Only seed for specific tenant schema')
        parser.add_argument('--dry-run', action='store_true', help='Preview without writing')

    def handle(self, *args, **options):
        from apps.nexus_core.models import Permission, RolePermission, Tenant, User
        from apps.nexus_core.managers import set_current_tenant

        tenant_schema = options.get('tenant')
        dry_run = options.get('dry_run', False)

        if tenant_schema:
            tenants = Tenant.objects.filter(schema_name=tenant_schema)
        else:
            tenants = Tenant.objects.filter(is_active=True)

        for tenant in tenants:
            self.stdout.write(f'\nProcessing tenant: {tenant.name} ({tenant.schema_name})')
            set_current_tenant(tenant)
            self._seed_tenant(tenant, dry_run)

        self.stdout.write(self.style.SUCCESS('\nPermission seeding complete.'))

    def _seed_tenant(self, tenant, dry_run: bool):
        from apps.nexus_core.models import Permission, RolePermission, User

        # Step 1: Create/update Permission records
        perm_map = {}
        for module, resource, action, description in PERMISSIONS:
            codename = f'{module}.{resource}.{action}'
            if not dry_run:
                perm, created = Permission.objects.update_or_create(
                    tenant=tenant,
                    codename=codename,
                    defaults={
                        'module': module,
                        'resource': resource,
                        'action': action,
                        'description': description,
                    }
                )
                perm_map[codename] = perm
                if created:
                    self.stdout.write(f'  + Permission: {codename}')
            else:
                self.stdout.write(f'  [DRY] Would create: {codename}')

        # Step 2: Create RolePermission grants
        for role, patterns in ROLE_GRANTS.items():
            if '*' in patterns:
                # Grant all permissions to this role
                target_codenames = list(perm_map.keys())
            else:
                # Match patterns like 'orders.*' or 'orders.order.read'
                target_codenames = []
                for pattern in patterns:
                    if pattern.endswith('.*'):
                        prefix = pattern[:-2]
                        matching = [c for c in perm_map if c.startswith(prefix + '.')]
                        target_codenames.extend(matching)
                    elif pattern in perm_map:
                        target_codenames.append(pattern)

            if not dry_run:
                for codename in set(target_codenames):
                    perm = perm_map.get(codename)
                    if perm:
                        RolePermission.objects.get_or_create(
                            tenant=tenant,
                            role=role,
                            permission=perm,
                            defaults={'granted': True},
                        )
            else:
                self.stdout.write(f'  [DRY] {role} → {len(set(target_codenames))} permissions')

        if not dry_run:
            self.stdout.write(f'  ✓ Seeded {len(perm_map)} permissions for {tenant.name}')
