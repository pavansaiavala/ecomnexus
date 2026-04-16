# Generated migration for WMS - Add created_by and deleted_at fields
# NOTE: This migration only adds fields, does NOT alter ID fields
# The ID fields should remain as they were in migration 0002

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_wms', '0002_phase6_wms_complete'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # Add created_by and deleted_at to OperatorShift
        migrations.AddField(
            model_name='operatorshift',
            name='created_by',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='+',
                to=settings.AUTH_USER_MODEL
            ),
        ),
        migrations.AddField(
            model_name='operatorshift',
            name='deleted_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        # Add created_by and deleted_at to PackingStation
        migrations.AddField(
            model_name='packingstation',
            name='created_by',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='+',
                to=settings.AUTH_USER_MODEL
            ),
        ),
        migrations.AddField(
            model_name='packingstation',
            name='deleted_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        # Add created_by and deleted_at to PutawayTask
        migrations.AddField(
            model_name='putawaytask',
            name='created_by',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='+',
                to=settings.AUTH_USER_MODEL
            ),
        ),
        migrations.AddField(
            model_name='putawaytask',
            name='deleted_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        # Add created_by and deleted_at to Warehouse
        migrations.AddField(
            model_name='warehouse',
            name='created_by',
            field=models.ForeignKey(
                blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='+',
                to=settings.AUTH_USER_MODEL
            ),
        ),
        migrations.AddField(
            model_name='warehouse',
            name='deleted_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
