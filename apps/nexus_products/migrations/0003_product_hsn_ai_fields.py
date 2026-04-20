"""Phase 2.4 — HSN AI classifier: persist the AI suggestion + timestamp."""
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_products', '0002_add_warranty_months_to_product'),
    ]

    operations = [
        migrations.AddField(
            model_name='product',
            name='suggested_hsn_code',
            field=models.CharField(blank=True, db_index=True, max_length=20),
        ),
        migrations.AddField(
            model_name='product',
            name='hsn_classified_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
