# Generated for PROMPT-10: ENG-004 (tier downgrade) + ENG-005 (points expiration)

import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_engagement', '0001_initial'),
        ('nexus_core', '0001_initial'),
        ('nexus_customers', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # ENG-005: add expiry_months + min_redemption to LoyaltyProgram
        migrations.AddField(
            model_name='loyaltyprogram',
            name='expiry_months',
            field=models.IntegerField(
                default=12,
                help_text='Months after which earned points expire (0 = never)',
            ),
        ),
        migrations.AddField(
            model_name='loyaltyprogram',
            name='min_redemption',
            field=models.IntegerField(
                default=100,
                help_text='Minimum points required to redeem in one transaction',
            ),
        ),
        # ENG-005: add expires_at to LoyaltyTransaction
        migrations.AddField(
            model_name='loyaltytransaction',
            name='expires_at',
            field=models.DateTimeField(
                blank=True,
                db_index=True,
                null=True,
                help_text='Populated for EARN transactions; null = no expiry',
            ),
        ),
        # ENG-004: new LoyaltyTierChange model
        migrations.CreateModel(
            name='LoyaltyTierChange',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('from_tier', models.CharField(blank=True, max_length=50)),
                ('to_tier', models.CharField(blank=True, max_length=50)),
                ('reason', models.CharField(
                    choices=[('UPGRADE', 'Upgrade'), ('DOWNGRADE', 'Downgrade'), ('INITIAL', 'Initial')],
                    default='UPGRADE',
                    max_length=50,
                )),
                ('trailing_12m_order_value_paise', models.BigIntegerField(default=0)),
                ('created_by', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                )),
                ('customer', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='tier_changes',
                    to='nexus_customers.customer',
                )),
                ('tenant', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant',
                )),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
    ]
