"""
Migration: add `version` IntegerField to Order for optimistic locking.
Closes: CHAOS-042
"""
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_orders', '0005_order_flow_definition_order_flow_entered_at_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='version',
            field=models.IntegerField(default=0),
        ),
    ]
