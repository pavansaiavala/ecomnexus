# Generated manually — GST compliance fields for e-invoice (FIN-008)

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_finance', '0004_phase20_kpi_snapshot'),
    ]

    operations = [
        # E-invoice IRN fields on Invoice
        migrations.AddField(
            model_name='invoice',
            name='ack_no',
            field=models.CharField(
                blank=True,
                default='',
                help_text='IRP Acknowledgment Number',
                max_length=50,
            ),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name='invoice',
            name='ack_date',
            field=models.CharField(
                blank=True,
                default='',
                help_text='IRP Acknowledgment Date',
                max_length=30,
            ),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name='invoice',
            name='signed_qr_code',
            field=models.TextField(
                blank=True,
                default='',
                help_text='Base64 signed QR code from IRP',
            ),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name='invoice',
            name='signed_invoice',
            field=models.TextField(
                blank=True,
                default='',
                help_text='Signed invoice payload from IRP',
            ),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name='invoice',
            name='irn_status',
            field=models.CharField(
                choices=[
                    ('NOT_APPLICABLE', 'Not Applicable'),
                    ('PENDING_IRN', 'Pending IRN'),
                    ('GENERATED', 'Generated'),
                    ('FAILED', 'Failed'),
                ],
                db_index=True,
                default='NOT_APPLICABLE',
                help_text='E-invoice IRN generation status',
                max_length=20,
            ),
        ),
    ]
