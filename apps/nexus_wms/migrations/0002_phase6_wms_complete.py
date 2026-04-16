# Generated migration for Phase 6 WMS completion
# Adds 5 fields to PickTask + creates 4 new models

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_wms', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # Add Phase 6 fields to PickTask
        migrations.AddField(
            model_name='picktask',
            name='wave_id',
            field=models.UUIDField(blank=True, db_index=True, null=True),
        ),
        migrations.AddField(
            model_name='picktask',
            name='task_type',
            field=models.CharField(
                choices=[
                    ('SINGLE', 'Single Order'),
                    ('BATCH', 'Batch Wave'),
                    ('ZONE', 'Zone Pick'),
                    ('CLUSTER', 'Cluster Pick'),
                ],
                default='SINGLE',
                max_length=10,
            ),
        ),
        migrations.AddField(
            model_name='picktask',
            name='pick_priority',
            field=models.CharField(
                choices=[('LOW', 'Low'), ('NORMAL', 'Normal'), ('HIGH', 'High')],
                default='NORMAL',
                max_length=10,
            ),
        ),
        migrations.AddField(
            model_name='picktask',
            name='pick_list',
            field=models.JSONField(
                default=list,
                help_text='[{sku_id, bin_code, zone_name, qty_required, qty_picked, status, scanned_barcode}]',
            ),
        ),
        migrations.AddField(
            model_name='picktask',
            name='items_picked',
            field=models.IntegerField(default=0),
        ),
        migrations.AddField(
            model_name='picktask',
            name='total_items',
            field=models.IntegerField(default=0),
        ),
        migrations.AddField(
            model_name='picktask',
            name='short_picks',
            field=models.JSONField(default=list),
        ),
        migrations.AddField(
            model_name='picktask',
            name='scan_errors',
            field=models.IntegerField(default=0),
        ),
        migrations.AddField(
            model_name='picktask',
            name='weight_actual_g',
            field=models.IntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='picktask',
            name='weight_expected_g',
            field=models.IntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='picktask',
            name='weight_check_passed',
            field=models.BooleanField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='picktask',
            name='label_printed',
            field=models.BooleanField(default=False),
        ),

        # Create Warehouse model
        migrations.CreateModel(
            name='Warehouse',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(default=False)),
                ('code', models.CharField(max_length=50, unique=True)),
                ('name', models.CharField(max_length=255)),
                ('lat', models.FloatField()),
                ('lng', models.FloatField()),
                ('address', models.TextField(blank=True)),
                ('is_active', models.BooleanField(default=True)),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
            ],
            options={'app_label': 'nexus_wms', 'unique_together': {('tenant', 'code')}},
        ),

        # Create PackingStation model
        migrations.CreateModel(
            name='PackingStation',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(default=False)),
                ('code', models.CharField(max_length=50)),
                ('name', models.CharField(max_length=255)),
                ('capacity_per_hour', models.IntegerField(default=50)),
                ('is_active', models.BooleanField(default=True)),
                ('warehouse', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='packing_stations', to='nexus_wms.warehouse')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
            ],
            options={'app_label': 'nexus_wms', 'unique_together': {('tenant', 'warehouse', 'code')}},
        ),

        # Create PutawayTask model
        migrations.CreateModel(
            name='PutawayTask',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(default=False)),
                ('receipt_id', models.UUIDField(db_index=True)),
                ('sku', models.CharField(max_length=255)),
                ('quantity_received', models.IntegerField()),
                ('quantity_putaway', models.IntegerField(default=0)),
                ('status', models.CharField(choices=[('ASSIGNED', 'Assigned'), ('IN_PROGRESS', 'In Progress'), ('COMPLETED', 'Completed')], default='ASSIGNED', max_length=15)),
                ('started_at', models.DateTimeField(blank=True, null=True)),
                ('completed_at', models.DateTimeField(blank=True, null=True)),
                ('bin_location', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='putaway_tasks', to='nexus_wms.binlocation')),
                ('operator', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='putaway_tasks', to=settings.AUTH_USER_MODEL)),
                ('warehouse', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='putaway_tasks', to='nexus_wms.warehouse')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
            ],
            options={'app_label': 'nexus_wms', 'ordering': ['-created_at']},
        ),

        # Create OperatorShift model
        migrations.CreateModel(
            name='OperatorShift',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(default=False)),
                ('shift_type', models.CharField(choices=[('MORNING', 'Morning (6am-2pm)'), ('AFTERNOON', 'Afternoon (2pm-10pm)'), ('NIGHT', 'Night (10pm-6am)')], max_length=15)),
                ('shift_date', models.DateField(db_index=True)),
                ('planned_hours', models.FloatField(default=8.0)),
                ('actual_hours', models.FloatField(blank=True, null=True)),
                ('items_processed', models.IntegerField(default=0)),
                ('breaks_taken', models.IntegerField(default=0)),
                ('check_in_at', models.DateTimeField(blank=True, null=True)),
                ('check_out_at', models.DateTimeField(blank=True, null=True)),
                ('notes', models.TextField(blank=True)),
                ('operator', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='operator_shifts', to=settings.AUTH_USER_MODEL)),
                ('packing_station', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='operator_shifts', to='nexus_wms.packingstation')),
                ('warehouse', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='operator_shifts', to='nexus_wms.warehouse')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
            ],
            options={'app_label': 'nexus_wms', 'unique_together': {('tenant', 'operator', 'shift_date', 'shift_type')}},
        ),

        # Add packing_station FK to PickTask
        migrations.AddField(
            model_name='picktask',
            name='packing_station',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='pick_tasks',
                to='nexus_wms.packingstation',
            ),
        ),
    ]
