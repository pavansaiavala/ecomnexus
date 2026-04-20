# Generated for Phase 2 Tax Engine v2 — allow platform-default GSTRule rows
# (tenant=NULL) so the resolver can fall back to the shared schedule.

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_finance', '0008_invoice_amount_paid_paise_invoice_paid_at_and_more'),
    ]

    operations = [
        migrations.AlterField(
            model_name='gstrule',
            name='tenant',
            field=models.ForeignKey(
                blank=True,
                help_text='Leave blank for platform-default rules that apply to every tenant.',
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                to='nexus_core.tenant',
            ),
        ),
    ]
