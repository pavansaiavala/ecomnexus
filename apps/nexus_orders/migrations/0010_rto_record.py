"""Migration 0010 — Add RTORecord model for RTO lifecycle tracking."""
import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models
import uuid


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_orders', '0009_perf_indexes'),
        ('nexus_core', '0014_rename_aidecisionlog_email_unique'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='RTORecord',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('awb_number', models.CharField(blank=True, db_index=True, max_length=50)),
                ('carrier_code', models.CharField(blank=True, max_length=30)),
                ('reason', models.CharField(
                    choices=[
                        ('CUSTOMER_REFUSED', 'Customer Refused'),
                        ('ADDRESS_NOT_FOUND', 'Address Not Found'),
                        ('CUSTOMER_UNAVAILABLE', 'Customer Unavailable'),
                        ('FAKE_ATTEMPT', 'Fake Delivery Attempt'),
                        ('COD_NOT_READY', 'COD Amount Not Ready'),
                        ('OTHER', 'Other'),
                    ],
                    default='OTHER',
                    max_length=30,
                )),
                ('reason_detail', models.TextField(blank=True)),
                ('status', models.CharField(
                    choices=[
                        ('INITIATED', 'Initiated'),
                        ('PICKED_UP', 'Picked Up'),
                        ('IN_TRANSIT', 'In Transit'),
                        ('DELIVERED', 'Delivered to Warehouse'),
                        ('QC_PENDING', 'QC Pending'),
                        ('RESTOCKED', 'Restocked'),
                        ('DAMAGED', 'Damaged'),
                        ('LOST', 'Lost in Transit'),
                    ],
                    db_index=True,
                    default='INITIATED',
                    max_length=20,
                )),
                ('initiated_at', models.DateTimeField(auto_now_add=True)),
                ('picked_up_at', models.DateTimeField(blank=True, null=True)),
                ('delivered_at', models.DateTimeField(blank=True, null=True)),
                ('restocked_at', models.DateTimeField(blank=True, null=True)),
                ('warehouse_id', models.UUIDField(blank=True, null=True)),
                ('ndr_attempt_count', models.IntegerField(default=0)),
                ('qc_notes', models.TextField(blank=True)),
                ('refund_issued', models.BooleanField(default=False)),
                ('refund_amount_paise', models.BigIntegerField(default=0)),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='%(app_label)s_%(class)s_set',
                    to='nexus_core.tenant',
                )),
                ('created_by', models.ForeignKey(
                    blank=True,
                    null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                )),
                ('order', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='rto_records',
                    to='nexus_orders.order',
                )),
            ],
            options={
                'app_label': 'nexus_orders',
            },
        ),
        migrations.AddIndex(
            model_name='rtorecord',
            index=models.Index(
                fields=['tenant', 'status', '-initiated_at'],
                name='nexus_order_rto_tenant_status_idx',
            ),
        ),
        migrations.AddIndex(
            model_name='rtorecord',
            index=models.Index(
                fields=['order'],
                name='nexus_order_rto_order_idx',
            ),
        ),
    ]
