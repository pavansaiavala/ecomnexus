# Generated for Phase 2 Tax Engine v2 — Pincode → State resolver

import uuid

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_core', '0011_tosacceptance'),
    ]

    operations = [
        migrations.CreateModel(
            name='Pincode',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('pincode', models.CharField(db_index=True, max_length=6, unique=True)),
                ('state_code', models.CharField(
                    db_index=True,
                    help_text="ISO 3166-2:IN subdivision code without the 'IN-' prefix (e.g. 'KA', 'MH', 'DL')",
                    max_length=2,
                )),
                ('district', models.CharField(blank=True, max_length=80)),
                ('region', models.CharField(blank=True, max_length=80)),
                ('is_active', models.BooleanField(db_index=True, default=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'indexes': [
                    models.Index(fields=['state_code', 'is_active'], name='nexus_core__pincode_state_idx'),
                ],
            },
        ),
    ]
