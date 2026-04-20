# Handwritten initial migration for nexus_bridges.

import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('nexus_core', '0012_pincode'),
        ('nexus_orders', '0008_backfill_total_paid'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='BridgeInstallation',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False,
                                        primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('platform', models.CharField(
                    choices=[('WOOCOMMERCE', 'WooCommerce'),
                             ('SHOPIFY', 'Shopify'),
                             ('WEBFLOW', 'Webflow')],
                    db_index=True, max_length=20)),
                ('site_url', models.URLField(max_length=500)),
                ('access_token', models.JSONField(
                    blank=True, default=dict,
                    help_text='Encrypted access token used by Nexus to call the bridge')),
                ('bridge_secret', models.JSONField(
                    blank=True, default=dict,
                    help_text='Encrypted HMAC secret — bridge uses this to sign '
                              'inbound calls to Nexus')),
                ('webhook_secret', models.JSONField(
                    blank=True, default=dict,
                    help_text='Encrypted HMAC secret — Nexus uses this to sign '
                              'outbound webhooks to the bridge')),
                ('public_tracking_key', models.CharField(
                    blank=True, db_index=True, max_length=64,
                    help_text='Publishable key embedded in <script> tags for '
                              'behavioral tracking')),
                ('scopes', models.JSONField(blank=True, default=list)),
                ('capabilities', models.JSONField(blank=True, default=dict)),
                ('status', models.CharField(
                    choices=[('ACTIVE', 'Active'),
                             ('PAUSED', 'Paused'),
                             ('ERROR', 'Error'),
                             ('UNINSTALLED', 'Uninstalled')],
                    db_index=True, default='ACTIVE', max_length=20)),
                ('last_heartbeat_at', models.DateTimeField(blank=True, null=True)),
                ('installed_at', models.DateTimeField(auto_now_add=True)),
                ('uninstalled_at', models.DateTimeField(blank=True, null=True)),
                ('created_by', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+', to=settings.AUTH_USER_MODEL)),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant')),
            ],
        ),
        migrations.CreateModel(
            name='BridgeEvent',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False,
                                        primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('event_type', models.CharField(db_index=True, max_length=40)),
                ('external_event_id', models.CharField(
                    blank=True, max_length=128,
                    help_text='Bridge-supplied idempotency key')),
                ('raw_payload', models.JSONField(default=dict)),
                ('processing_result', models.CharField(
                    choices=[('PENDING', 'Pending'),
                             ('SUCCESS', 'Success'),
                             ('FAILED', 'Failed'),
                             ('SKIPPED_DUPLICATE', 'Skipped duplicate')],
                    default='PENDING', max_length=20)),
                ('error_msg', models.TextField(blank=True)),
                ('received_at', models.DateTimeField(auto_now_add=True)),
                ('processed_at', models.DateTimeField(blank=True, null=True)),
                ('bridge', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='events',
                    to='nexus_bridges.bridgeinstallation')),
                ('created_by', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+', to=settings.AUTH_USER_MODEL)),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant')),
            ],
        ),
        migrations.CreateModel(
            name='TrackingEvent',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False,
                                        primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('visitor_id', models.CharField(db_index=True, max_length=64)),
                ('session_id', models.CharField(blank=True, max_length=64)),
                ('event_name', models.CharField(db_index=True, max_length=64)),
                ('url', models.URLField(blank=True, max_length=1000)),
                ('referrer', models.URLField(blank=True, max_length=1000)),
                ('product_id', models.CharField(blank=True, max_length=128)),
                ('payload', models.JSONField(blank=True, default=dict)),
                ('received_at', models.DateTimeField(auto_now_add=True)),
                ('bridge', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='tracking_events',
                    to='nexus_bridges.bridgeinstallation')),
                ('created_by', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+', to=settings.AUTH_USER_MODEL)),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant')),
            ],
        ),
        migrations.CreateModel(
            name='AbandonedCart',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False,
                                        primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('visitor_id', models.CharField(db_index=True, max_length=64)),
                ('customer_email', models.EmailField(blank=True, max_length=254)),
                ('items_json', models.JSONField(default=list)),
                ('subtotal_paise', models.BigIntegerField(default=0)),
                ('last_activity_at', models.DateTimeField(db_index=True)),
                ('recovery_email_sent_at', models.DateTimeField(blank=True, null=True)),
                ('recovered_at', models.DateTimeField(blank=True, null=True)),
                ('bridge', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='abandoned_carts',
                    to='nexus_bridges.bridgeinstallation')),
                ('order', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='recovered_from_cart',
                    to='nexus_orders.order')),
                ('created_by', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+', to=settings.AUTH_USER_MODEL)),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant')),
            ],
        ),
        # Indexes
        migrations.AddIndex(
            model_name='bridgeinstallation',
            index=models.Index(fields=['tenant', 'status'],
                               name='nexus_brg_inst_ts_idx'),
        ),
        migrations.AddIndex(
            model_name='bridgeinstallation',
            index=models.Index(fields=['tenant', 'platform'],
                               name='nexus_brg_inst_tp_idx'),
        ),
        migrations.AddIndex(
            model_name='bridgeinstallation',
            index=models.Index(fields=['public_tracking_key'],
                               name='nexus_brg_inst_ptk_idx'),
        ),
        migrations.AddConstraint(
            model_name='bridgeinstallation',
            constraint=models.UniqueConstraint(
                fields=('tenant', 'platform', 'site_url'),
                name='uq_bridge_tenant_platform_site'),
        ),
        migrations.AddIndex(
            model_name='bridgeevent',
            index=models.Index(fields=['tenant', 'event_type', '-received_at'],
                               name='nexus_brg_evt_ttr_idx'),
        ),
        migrations.AddIndex(
            model_name='bridgeevent',
            index=models.Index(fields=['bridge', 'processing_result'],
                               name='nexus_brg_evt_bpr_idx'),
        ),
        migrations.AddConstraint(
            model_name='bridgeevent',
            constraint=models.UniqueConstraint(
                condition=models.Q(('external_event_id__gt', '')),
                fields=('bridge', 'external_event_id'),
                name='uq_bridge_external_event_id'),
        ),
        migrations.AddIndex(
            model_name='trackingevent',
            index=models.Index(fields=['tenant', 'visitor_id', '-received_at'],
                               name='nexus_brg_trk_tvr_idx'),
        ),
        migrations.AddIndex(
            model_name='trackingevent',
            index=models.Index(fields=['tenant', 'event_name', '-received_at'],
                               name='nexus_brg_trk_ten_idx'),
        ),
        migrations.AddIndex(
            model_name='abandonedcart',
            index=models.Index(
                fields=['tenant', '-last_activity_at'],
                name='idx_cart_active_recovery',
                condition=models.Q(('recovered_at__isnull', True))),
        ),
        migrations.AddIndex(
            model_name='abandonedcart',
            index=models.Index(fields=['tenant', 'visitor_id'],
                               name='nexus_brg_crt_tv_idx'),
        ),
        migrations.AddIndex(
            model_name='abandonedcart',
            index=models.Index(fields=['tenant', 'customer_email'],
                               name='nexus_brg_crt_tc_idx'),
        ),
    ]
