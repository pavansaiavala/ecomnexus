# Generated for PROMPT-10: B2B-060 (consolidated invoicing)

import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_b2b', '0002_phase8_returns_qc_complete'),
        ('nexus_core', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # Add consolidation fields to B2BAccount
        migrations.AddField(
            model_name='b2baccount',
            name='consolidation_enabled',
            field=models.BooleanField(
                default=False,
                help_text='When True, orders are rolled up into a single monthly invoice',
            ),
        ),
        migrations.AddField(
            model_name='b2baccount',
            name='billing_contact_email',
            field=models.EmailField(
                blank=True,
                help_text='Email address for consolidated invoice delivery',
            ),
        ),
        # New ConsolidatedInvoice model
        migrations.CreateModel(
            name='ConsolidatedInvoice',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('invoice_number', models.CharField(db_index=True, max_length=50)),
                ('period_year', models.IntegerField(help_text='Year of the billing period (e.g. 2026)')),
                ('period_month', models.IntegerField(help_text='Month of the billing period (1-12)')),
                ('status', models.CharField(
                    choices=[
                        ('DRAFT', 'Draft'),
                        ('ISSUED', 'Issued'),
                        ('PAID', 'Paid'),
                        ('OVERDUE', 'Overdue'),
                    ],
                    default='DRAFT',
                    max_length=10,
                )),
                ('total_paise', models.BigIntegerField(default=0)),
                ('cgst_paise', models.BigIntegerField(default=0)),
                ('sgst_paise', models.BigIntegerField(default=0)),
                ('igst_paise', models.BigIntegerField(default=0)),
                ('line_items_json', models.JSONField(default=list)),
                ('pdf_url', models.URLField(blank=True)),
                ('emailed_at', models.DateTimeField(blank=True, null=True)),
                ('b2b_account', models.ForeignKey(
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name='consolidated_invoices',
                    to='nexus_b2b.b2baccount',
                )),
                ('created_by', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                )),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant',
                )),
            ],
            options={
                'ordering': ['-period_year', '-period_month'],
            },
        ),
        migrations.AddIndex(
            model_name='consolidatedinvoice',
            index=models.Index(
                fields=['tenant', 'b2b_account', 'period_year', 'period_month'],
                name='nexus_b2b_cons_idx',
            ),
        ),
        migrations.AlterUniqueTogether(
            name='consolidatedinvoice',
            unique_together={('tenant', 'b2b_account', 'period_year', 'period_month')},
        ),
    ]
