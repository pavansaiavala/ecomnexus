# Generated manually — ITCRecord model (Phase 2.5 tax-filing)

import django.db.models.deletion
import uuid

from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_finance', '0009_gstrule_tenant_nullable'),
        ('nexus_core', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='ITCRecord',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('invoice_number', models.CharField(db_index=True, max_length=64)),
                ('vendor_gstin', models.CharField(db_index=True, max_length=15)),
                ('taxable_paise', models.BigIntegerField(default=0)),
                ('igst_paise', models.BigIntegerField(default=0)),
                ('cgst_paise', models.BigIntegerField(default=0)),
                ('sgst_paise', models.BigIntegerField(default=0)),
                ('cess_paise', models.BigIntegerField(default=0)),
                ('status', models.CharField(
                    choices=[
                        ('MATCHED', 'Matched'),
                        ('MISMATCH', 'Amount Mismatch'),
                        ('UNCLAIMED', 'In 2A, not claimed'),
                        ('MISSING_IN_2A', 'In our books, missing from 2A'),
                    ],
                    db_index=True,
                    default='UNCLAIMED',
                    max_length=20,
                )),
                ('source', models.CharField(
                    choices=[
                        ('2A', 'GSTR-2A upload'),
                        ('2B', 'GSTR-2B upload'),
                        ('LOCAL', 'Local purchase ledger'),
                    ],
                    db_index=True,
                    default='2A',
                    max_length=10,
                )),
                ('source_file', models.CharField(blank=True, max_length=255)),
                ('matched_invoice_id', models.UUIDField(blank=True, db_index=True, null=True)),
                ('period_year', models.IntegerField(blank=True, db_index=True, null=True)),
                ('period_month', models.IntegerField(blank=True, db_index=True, null=True)),
                ('tenant', models.ForeignKey(
                    db_index=True,
                    on_delete=django.db.models.deletion.CASCADE,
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
                'app_label': 'nexus_finance',
                'unique_together': {('tenant', 'vendor_gstin', 'invoice_number', 'source')},
            },
        ),
        migrations.AddIndex(
            model_name='itcrecord',
            index=models.Index(
                fields=['tenant', 'status', 'period_year', 'period_month'],
                name='nexus_finan_tenant__b00a26_idx',
            ),
        ),
        migrations.AddIndex(
            model_name='itcrecord',
            index=models.Index(
                fields=['tenant', 'vendor_gstin'],
                name='nexus_finan_tenant__4eee59_idx',
            ),
        ),
    ]
