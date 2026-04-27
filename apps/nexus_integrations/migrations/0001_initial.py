import django.db.models.deletion
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('nexus_core', '0014_rename_aidecisionlog_email_unique'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='IntegrationConfig',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('integration_type', models.CharField(
                    choices=[
                        ('TALLY', 'Tally ERP'),
                        ('WHATSAPP', 'WhatsApp Cloud API'),
                        ('ONDC', 'ONDC Protocol'),
                        ('RAZORPAY', 'Razorpay'),
                        ('PAYU', 'PayU'),
                        ('STRIPE', 'Stripe'),
                    ],
                    max_length=20,
                )),
                ('config', models.JSONField(default=dict)),
                ('is_active', models.BooleanField(default=True)),
                ('last_synced_at', models.DateTimeField(blank=True, null=True)),
                ('created_by', models.ForeignKey(
                    blank=True,
                    null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                )),
                ('tenant', models.ForeignKey(
                    db_index=True,
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant',
                )),
            ],
            options={
                'unique_together': {('tenant', 'integration_type')},
            },
        ),
        migrations.CreateModel(
            name='IntegrationLog',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('integration_type', models.CharField(max_length=20)),
                ('direction', models.CharField(
                    choices=[
                        ('INBOUND', 'Inbound'),
                        ('OUTBOUND', 'Outbound'),
                    ],
                    max_length=10,
                )),
                ('event', models.CharField(max_length=100)),
                ('payload', models.JSONField(default=dict)),
                ('response', models.JSONField(default=dict)),
                ('status', models.CharField(
                    choices=[
                        ('SUCCESS', 'Success'),
                        ('FAILED', 'Failed'),
                        ('PENDING', 'Pending'),
                    ],
                    default='PENDING',
                    max_length=10,
                )),
                ('error', models.TextField(blank=True)),
                ('duration_ms', models.IntegerField(blank=True, null=True)),
                ('created_by', models.ForeignKey(
                    blank=True,
                    null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                )),
                ('tenant', models.ForeignKey(
                    db_index=True,
                    on_delete=django.db.models.deletion.CASCADE,
                    to='nexus_core.tenant',
                )),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.AddIndex(
            model_name='integrationlog',
            index=models.Index(
                fields=['tenant', 'integration_type', 'status'],
                name='nexus_integ_tenant__integ_status_idx',
            ),
        ),
        migrations.AddIndex(
            model_name='integrationlog',
            index=models.Index(
                fields=['tenant', 'created_at'],
                name='nexus_integ_tenant__created_at_idx',
            ),
        ),
    ]
