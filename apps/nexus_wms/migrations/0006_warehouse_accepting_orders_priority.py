from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_wms', '0005_remove_inboundreceipt_unique_tenant_receipt_number_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='warehouse',
            name='is_accepting_orders',
            field=models.BooleanField(
                default=True,
                help_text='If False, new orders are not routed here; existing orders continue.'
            ),
        ),
        migrations.AddField(
            model_name='warehouse',
            name='priority',
            field=models.IntegerField(
                default=100,
                help_text='Lower number = higher priority when multiple warehouses can fulfill.'
            ),
        ),
    ]
