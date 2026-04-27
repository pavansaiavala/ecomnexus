import datetime
import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_core', '0013_rename_nexus_core__pincode_state_idx_nexus_core__state_c_02aa28_idx'),
        ('nexus_finance', '0011_tcs_record'),
        ('nexus_orders', '0009_perf_indexes'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='EWayBill',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('ewb_number', models.CharField(blank=True, db_index=True, max_length=20)),
                ('gstin_supplier', models.CharField(max_length=15)),
                ('gstin_recipient', models.CharField(blank=True, max_length=15)),
                ('document_number', models.CharField(max_length=50)),
                ('document_date', models.DateField()),
                ('total_value', models.BigIntegerField(help_text='In paise')),
                ('hsn_code', models.CharField(blank=True, max_length=8)),
                ('transport_mode', models.CharField(
                    choices=[('1', 'Road'), ('2', 'Rail'), ('3', 'Air'), ('4', 'Ship')],
                    default='1',
                    max_length=10,
                )),
                ('vehicle_number', models.CharField(blank=True, max_length=20)),
                ('distance_km', models.IntegerField(default=0)),
                ('status', models.CharField(
                    choices=[('GENERATED', 'Generated'), ('CANCELLED', 'Cancelled'), ('EXPIRED', 'Expired')],
                    db_index=True,
                    default='GENERATED',
                    max_length=15,
                )),
                ('valid_upto', models.DateTimeField(blank=True, null=True)),
                ('nic_response', models.JSONField(default=dict, help_text='Raw NIC API response')),
                ('cancel_reason', models.CharField(blank=True, max_length=255)),
                ('cancelled_at', models.DateTimeField(blank=True, null=True)),
                ('created_by', models.ForeignKey(
                    blank=True,
                    null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                )),
                ('order', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='eway_bills',
                    to='nexus_orders.order',
                )),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant',
                )),
            ],
            options={
                'app_label': 'nexus_finance',
                'indexes': [
                    models.Index(fields=['tenant', 'status', '-created_at'], name='nexus_finan_tenant__ewb_status_idx'),
                    models.Index(fields=['order'], name='nexus_finan_order__ewb_idx'),
                ],
            },
        ),
    ]
