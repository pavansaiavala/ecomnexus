"""
python manage.py onboard_tenant --schema <schema_name> [--plan STARTER]

Seeds a freshly-created tenant with:
  1. Default WorkflowRules (order lifecycle automations)
  2. Default TaxRules (GST @ 18% for HSN 9999)
  3. Default NotificationTemplates (ORDER_CONFIRMED, ORDER_SHIPPED, ORDER_DELIVERED)
  4. PluginConfig records (all plugins, is_active=False)
  5. FeatureFlag records from SubscriptionPlan.features
"""
from django.core.management.base import BaseCommand
from django.utils import timezone


class Command(BaseCommand):
    help = 'Onboard a new tenant with default seed data'

    def add_arguments(self, parser):
        parser.add_argument('--schema', type=str, required=True)
        parser.add_argument('--plan', type=str, default='STARTER')

    def handle(self, *args, **options):
        from apps.nexus_core.models import (
            FeatureFlag, PluginConfig, Tenant, TenantSettings, WorkflowRule
        )
        from apps.nexus_core.managers import set_current_tenant

        tenant = Tenant.objects.get(schema_name=options['schema'])
        set_current_tenant(tenant)
        self.stdout.write(f'Onboarding tenant: {tenant.name} ({tenant.schema_name})')

        # 1. Default WorkflowRules
        default_rules = [
            {'name': 'Auto-send OFD notification', 'trigger_event': 'order.out_for_delivery',
             'conditions': [], 'actions': [{'type': 'send_notification', 'params': {'event_type': 'ORDER_OFD'}}]},
            {'name': 'Flag high COD risk', 'trigger_event': 'order.created',
             'conditions': [{'field': 'is_cod', 'op': 'eq', 'value': True},
                            {'field': 'grand_total_paise', 'op': 'gte', 'value': 50000 * 100}],
             'actions': [{'type': 'set_field', 'params': {'field': 'priority', 'value': 'HIGH'}}]},
        ]
        for rule_data in default_rules:
            WorkflowRule.objects.get_or_create(
                tenant=tenant, name=rule_data['name'],
                defaults={**rule_data, 'is_active': True, 'priority': 100},
            )

        # 2. Default TaxRules
        try:
            from apps.nexus_finance.models import TaxRule
            from datetime import date
            TaxRule.objects.get_or_create(
                tenant=tenant, hsn_code='9999', effective_from=date(2024, 1, 1),
                defaults={'product_type': 'General', 'intra_state_rate': 18,
                          'inter_state_rate': 18, 'cess_rate': 0},
            )
        except ImportError:
            pass

        # 3. Default NotificationTemplates
        try:
            from apps.nexus_notifications.models import NotificationTemplate
            templates = [
                {'event_type': 'ORDER_CONFIRMED', 'channel': 'WHATSAPP',
                 'body_template': 'Hi {{customer_name}}! Your order {{order_number}} has been confirmed. Total: ₹{{grand_total}}'},
                {'event_type': 'ORDER_SHIPPED', 'channel': 'WHATSAPP',
                 'body_template': 'Your order {{order_number}} is on its way! Track: {{tracking_url}}'},
                {'event_type': 'ORDER_DELIVERED', 'channel': 'WHATSAPP',
                 'body_template': 'Your order {{order_number}} has been delivered! Hope you love it 🎉'},
                {'event_type': 'REVIEW_REQUEST', 'channel': 'WHATSAPP',
                 'body_template': 'Hi {{customer_name}}, how was your experience with order {{order_number}}? Reply to share your review!'},
                {'event_type': 'CLICK_COLLECT_OTP', 'channel': 'SMS',
                 'body_template': 'Your OTP for picking up order {{order_number}} at {{store}} is: {{otp}}'},
            ]
            for tmpl in templates:
                NotificationTemplate.objects.get_or_create(
                    tenant=tenant, event_type=tmpl['event_type'], channel=tmpl['channel'],
                    defaults={'body_template': tmpl['body_template'], 'is_active': True},
                )
        except ImportError:
            pass

        # 4. PluginConfig (all inactive by default)
        for plugin_name, _ in PluginConfig.PLUGIN_CHOICES:
            PluginConfig.objects.get_or_create(
                tenant=tenant, plugin_name=plugin_name,
                defaults={'is_active': False, 'config_json': {}},
            )

        # 5. FeatureFlags from plan
        plan_features = {
            'STARTER':    {'ai_enabled': False, 'b2b_portal': False, 'wms_enabled': False},
            'GROWTH':     {'ai_enabled': True,  'b2b_portal': False, 'wms_enabled': True},
            'BUSINESS':   {'ai_enabled': True,  'b2b_portal': True,  'wms_enabled': True},
            'ENTERPRISE': {'ai_enabled': True,  'b2b_portal': True,  'wms_enabled': True},
        }
        features = plan_features.get(options['plan'].upper(), plan_features['STARTER'])
        for flag_name, is_enabled in features.items():
            FeatureFlag.objects.get_or_create(
                tenant=tenant, flag_name=flag_name,
                defaults={'is_enabled': is_enabled, 'rollout_percentage': 100},
            )

        # Trigger RAG reindex — queues indexing for all orders, products, tickets
        try:
            from apps.nexus_zeron.tasks import bulk_reindex_tenant
            bulk_reindex_tenant.delay(str(tenant.id))
            self.stdout.write('  Queued RAG reindex for tenant')
        except ImportError:
            self.stdout.write('  nexus_zeron not installed — RAG reindex skipped')
        except Exception as e:
            self.stdout.write(f'  WARNING: RAG reindex dispatch failed: {e}')

        # Seed RBAC permissions for all roles
        try:
            from django.core.management import call_command
            call_command('seed_permissions', tenant=options['schema'])
            self.stdout.write('  RBAC permissions seeded')
        except Exception as e:
            self.stdout.write(f'  WARNING: seed_permissions failed: {e}')

        self.stdout.write(self.style.SUCCESS(
            f'✓ Tenant {tenant.name} onboarded with plan {options["plan"]}'
        ))
