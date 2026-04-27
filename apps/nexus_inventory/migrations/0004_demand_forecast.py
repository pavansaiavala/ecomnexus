import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_core', '0004_phase3_audit_logs_complete'),
        ('nexus_inventory', '0003_phase4_stock_ledger_reorder_channel'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='DemandForecast',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('variant_id', models.UUIDField(db_index=True)),
                ('sku', models.CharField(db_index=True, max_length=100)),
                ('period_type', models.CharField(
                    choices=[('WEEK', 'Week'), ('MONTH', 'Month')],
                    default='WEEK',
                    max_length=10,
                )),
                ('period_start', models.DateField(db_index=True)),
                ('predicted_qty', models.IntegerField(default=0)),
                ('lower_bound', models.IntegerField(default=0)),
                ('upper_bound', models.IntegerField(default=0)),
                ('confidence', models.FloatField(default=0.8)),
                ('model_used', models.CharField(
                    choices=[
                        ('SMA', 'Simple Moving Average'),
                        ('EWM', 'Exponential Weighted Mean'),
                        ('TREND', 'Linear Trend'),
                    ],
                    default='EWM',
                    max_length=10,
                )),
                ('reorder_suggested', models.BooleanField(default=False)),
                ('reorder_qty', models.IntegerField(default=0)),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='+',
                    to='nexus_core.tenant',
                )),
                ('created_by', models.ForeignKey(
                    blank=True,
                    null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                )),
            ],
            options={
                'app_label': 'nexus_inventory',
            },
        ),
        migrations.AlterUniqueTogether(
            name='demandforecast',
            unique_together={('tenant', 'variant_id', 'period_type', 'period_start')},
        ),
        migrations.AddIndex(
            model_name='demandforecast',
            index=models.Index(
                fields=['tenant', 'sku', '-period_start'],
                name='inv_dfcst_tenant_sku_period_idx',
            ),
        ),
        migrations.AddIndex(
            model_name='demandforecast',
            index=models.Index(
                fields=['tenant', 'reorder_suggested'],
                name='inv_dfcst_tenant_reorder_idx',
            ),
        ),
    ]
