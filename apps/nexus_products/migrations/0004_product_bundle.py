"""Migration 0004 — Add ProductBundle model for bundle/kit SKUs."""
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models
import uuid


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_products', '0003_product_hsn_ai_fields'),
        ('nexus_core', '0014_rename_aidecisionlog_email_unique'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='ProductBundle',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('quantity', models.IntegerField(
                    default=1,
                    help_text='Units of this component per bundle sold',
                )),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='%(app_label)s_%(class)s_set',
                    to='nexus_core.tenant',
                )),
                ('created_by', models.ForeignKey(
                    blank=True,
                    null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                )),
                ('bundle_product', models.ForeignKey(
                    help_text='The parent bundle/kit product',
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='bundle_components',
                    to='nexus_products.product',
                )),
                ('component_variant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='used_in_bundles',
                    to='nexus_products.productvariant',
                )),
            ],
            options={
                'app_label': 'nexus_products',
            },
        ),
        migrations.AlterUniqueTogether(
            name='productbundle',
            unique_together={('bundle_product', 'component_variant')},
        ),
        migrations.AddIndex(
            model_name='productbundle',
            index=models.Index(
                fields=['tenant', 'bundle_product'],
                name='nexus_produ_bundle_tenant_idx',
            ),
        ),
    ]
