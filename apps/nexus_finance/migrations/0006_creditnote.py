# Generated manually — CreditNote model (FIN-010)

import django.db.models.deletion
import django.utils.timezone
import uuid

from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_finance', '0005_gst_compliance'),
        ('nexus_core', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='CreditNote',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('credit_note_number', models.CharField(db_index=True, max_length=50)),
                ('refund_id', models.UUIDField(blank=True, db_index=True, null=True)),
                ('amount_paise', models.BigIntegerField(
                    help_text='Total credit note value in paise (excl. GST breakdown)'
                )),
                ('reason', models.CharField(
                    choices=[
                        ('RETURN', 'Product Return'),
                        ('PRICE_CORRECTION', 'Price Correction'),
                        ('CANCELLATION', 'Order Cancellation'),
                        ('GOODWILL', 'Goodwill Adjustment'),
                        ('OTHER', 'Other'),
                    ],
                    default='RETURN',
                    max_length=30,
                )),
                ('reason_detail', models.TextField(blank=True)),
                ('issue_date', models.DateField(default=django.utils.timezone.now)),
                ('cgst_paise', models.BigIntegerField(default=0)),
                ('sgst_paise', models.BigIntegerField(default=0)),
                ('igst_paise', models.BigIntegerField(default=0)),
                ('cess_paise', models.BigIntegerField(default=0)),
                ('pdf_url', models.URLField(blank=True, max_length=1000)),
                ('tenant', models.ForeignKey(
                    db_index=True,
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant',
                )),
                ('invoice', models.ForeignKey(
                    help_text='Original invoice this credit note offsets',
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name='credit_notes',
                    to='nexus_finance.invoice',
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
                'ordering': ['-created_at'],
                'app_label': 'nexus_finance',
                'unique_together': {('tenant', 'credit_note_number')},
            },
        ),
    ]
