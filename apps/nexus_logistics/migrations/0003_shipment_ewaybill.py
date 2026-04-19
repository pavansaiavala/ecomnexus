# Generated manually — E-waybill fields on Shipment (COMPLY-008)

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_logistics', '0002_phase9_rate_card'),
    ]

    operations = [
        migrations.AddField(
            model_name='shipment',
            name='ewb_number',
            field=models.CharField(
                blank=True,
                db_index=True,
                default='',
                help_text='NIC e-waybill number',
                max_length=30,
            ),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name='shipment',
            name='ewb_valid_from',
            field=models.DateTimeField(
                blank=True,
                null=True,
                help_text='EWB validity start',
            ),
        ),
        migrations.AddField(
            model_name='shipment',
            name='ewb_valid_until',
            field=models.DateTimeField(
                blank=True,
                null=True,
                help_text='EWB validity end',
            ),
        ),
        migrations.AddField(
            model_name='shipment',
            name='ewb_generated_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='shipment',
            name='ewb_status',
            field=models.CharField(
                choices=[
                    ('NOT_REQUIRED', 'Not Required'),
                    ('PENDING', 'Pending Generation'),
                    ('GENERATED', 'Generated'),
                    ('CANCELLED', 'Cancelled'),
                    ('FAILED', 'Failed'),
                ],
                db_index=True,
                default='NOT_REQUIRED',
                max_length=20,
            ),
        ),
    ]
