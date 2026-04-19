# Generated migration for nexus_promotions

import django.contrib.postgres.fields
import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('nexus_core', '0001_initial'),
        ('nexus_customers', '0001_initial'),
        ('nexus_orders', '0001_initial'),
        ('nexus_products', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Coupon',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('code', models.CharField(db_index=True, max_length=50)),
                ('name', models.CharField(max_length=200)),
                ('coupon_type', models.CharField(
                    choices=[
                        ('PERCENTAGE', 'Percentage off'),
                        ('FIXED', 'Fixed amount off'),
                        ('FREE_SHIPPING', 'Free shipping'),
                        ('BUY_X_GET_Y', 'Buy X Get Y'),
                    ],
                    default='PERCENTAGE',
                    max_length=20,
                )),
                ('value', models.DecimalField(decimal_places=2, max_digits=10)),
                ('min_order_value_paise', models.BigIntegerField(default=0)),
                ('max_discount_paise', models.BigIntegerField(blank=True, null=True)),
                ('valid_from', models.DateTimeField()),
                ('valid_until', models.DateTimeField()),
                ('max_uses_total', models.IntegerField(blank=True, null=True)),
                ('max_uses_per_customer', models.IntegerField(default=1)),
                ('times_used', models.IntegerField(default=0)),
                ('applicable_channels', django.contrib.postgres.fields.ArrayField(
                    base_field=models.CharField(max_length=30),
                    blank=True,
                    default=list,
                    size=None,
                )),
                ('applicable_customer_tiers', django.contrib.postgres.fields.ArrayField(
                    base_field=models.CharField(max_length=30),
                    blank=True,
                    default=list,
                    size=None,
                )),
                ('new_customers_only', models.BooleanField(default=False)),
                ('stackable', models.BooleanField(default=False)),
                ('priority', models.IntegerField(default=100)),
                ('is_active', models.BooleanField(default=True)),
                ('created_by', models.ForeignKey(
                    blank=True,
                    null=True,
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
                'ordering': ['priority', 'code'],
            },
        ),
        migrations.AddField(
            model_name='coupon',
            name='applicable_products',
            field=models.ManyToManyField(
                blank=True,
                related_name='coupons',
                to='nexus_products.product',
            ),
        ),
        migrations.AddField(
            model_name='coupon',
            name='applicable_categories',
            field=models.ManyToManyField(
                blank=True,
                related_name='coupons',
                to='nexus_products.productcategory',
            ),
        ),
        migrations.AddIndex(
            model_name='coupon',
            index=models.Index(fields=['tenant', 'code'], name='nexus_promo_tenant_code_idx'),
        ),
        migrations.AddIndex(
            model_name='coupon',
            index=models.Index(
                fields=['tenant', 'is_active', 'valid_from', 'valid_until'],
                name='nexus_promo_tenant_active_idx',
            ),
        ),
        migrations.AlterUniqueTogether(
            name='coupon',
            unique_together={('tenant', 'code')},
        ),
        migrations.CreateModel(
            name='CouponRedemption',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('discount_applied_paise', models.BigIntegerField()),
                ('redeemed_at', models.DateTimeField(auto_now_add=True)),
                ('coupon', models.ForeignKey(
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name='redemptions',
                    to='nexus_promotions.coupon',
                )),
                ('customer', models.ForeignKey(
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name='coupon_redemptions',
                    to='nexus_customers.customer',
                )),
                ('order', models.ForeignKey(
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name='coupon_redemptions',
                    to='nexus_orders.order',
                )),
                ('tenant', models.ForeignKey(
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
                'ordering': ['-redeemed_at'],
            },
        ),
        migrations.AddIndex(
            model_name='couponredemption',
            index=models.Index(fields=['coupon', 'customer'], name='nexus_promo_redemption_cust_idx'),
        ),
        migrations.AddIndex(
            model_name='couponredemption',
            index=models.Index(fields=['order'], name='nexus_promo_redemption_order_idx'),
        ),
    ]
