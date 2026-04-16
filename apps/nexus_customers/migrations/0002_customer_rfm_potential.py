# Generated migration: Add POTENTIAL to Customer RFM_SEGMENT_CHOICES

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_customers', '0001_initial'),
    ]

    operations = [
        migrations.AlterField(
            model_name='customer',
            name='rfm_segment',
            field=models.CharField(
                choices=[
                    ('CHAMPION', 'Champion'),
                    ('LOYAL', 'Loyal'),
                    ('POTENTIAL', 'Potential'),
                    ('AT_RISK', 'At Risk'),
                    ('LOST', 'Lost'),
                    ('NEW', 'New'),
                ],
                default='NEW',
                max_length=20,
            ),
        ),
    ]
