import uuid

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_core', '0014_rename_aidecisionlog_email_unique'),
        ('nexus_wms', '0006_warehouse_accepting_orders_priority'),
    ]

    operations = [
        migrations.CreateModel(
            name='Wave',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('priority', models.CharField(db_index=True, default='NORMAL', max_length=20)),
                ('status', models.CharField(
                    choices=[
                        ('OPEN', 'Open'), ('PICKING', 'Picking'), ('PACKING', 'Packing'),
                        ('DISPATCHED', 'Dispatched'), ('CANCELLED', 'Cancelled'),
                    ],
                    db_index=True, default='OPEN', max_length=15,
                )),
                ('order_count', models.IntegerField(default=0)),
                ('planned_at', models.DateTimeField(auto_now_add=True)),
                ('started_at', models.DateTimeField(blank=True, null=True)),
                ('completed_at', models.DateTimeField(blank=True, null=True)),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='waves',
                    to='nexus_core.tenant',
                )),
                ('warehouse', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='waves',
                    to='nexus_wms.warehouse',
                )),
            ],
            options={
                'indexes': [models.Index(fields=['tenant', 'status', '-planned_at'], name='nexus_wms_wave_tenant_status_idx')],
            },
        ),
        # Drop the old bare UUID column
        migrations.RemoveField(
            model_name='picktask',
            name='wave_id',
        ),
        # Add the proper FK
        migrations.AddField(
            model_name='picktask',
            name='wave',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='pick_tasks',
                to='nexus_wms.wave',
            ),
        ),
    ]
