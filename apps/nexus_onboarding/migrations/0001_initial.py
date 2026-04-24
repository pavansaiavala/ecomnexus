import uuid
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name='OnboardingSession',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('org_schema', models.CharField(
                    db_index=True,
                    help_text='django-tenants schema name for the org being onboarded',
                    max_length=63,
                )),
                ('status', models.CharField(
                    choices=[
                        ('PENDING', 'Pending'),
                        ('IN_PROGRESS', 'In Progress'),
                        ('COMPLETED', 'Completed'),
                        ('ABANDONED', 'Abandoned'),
                    ],
                    db_index=True,
                    default='PENDING',
                    max_length=20,
                )),
                ('current_question_id', models.CharField(blank=True, max_length=100)),
                ('started_at', models.DateTimeField(auto_now_add=True)),
                ('completed_at', models.DateTimeField(blank=True, null=True)),
                ('completion_pct', models.DecimalField(
                    decimal_places=2,
                    default=0,
                    help_text='Percentage of questions answered (0.00 – 100.00)',
                    max_digits=5,
                )),
                ('session_data', models.JSONField(
                    blank=True,
                    default=dict,
                    help_text='Arbitrary extra session state; extensible for future needs',
                )),
            ],
            options={
                'ordering': ['-started_at'],
                'app_label': 'nexus_onboarding',
            },
        ),
        migrations.CreateModel(
            name='OnboardingAnswer',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('session', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='answers',
                    to='nexus_onboarding.onboardingsession',
                )),
                ('question_id', models.CharField(db_index=True, max_length=100)),
                ('answer_value', models.JSONField(
                    help_text='Flexible: can be a string, list, number, or null',
                )),
                ('skipped', models.BooleanField(default=False)),
                ('answered_at', models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'ordering': ['answered_at'],
                'app_label': 'nexus_onboarding',
            },
        ),
        migrations.AddConstraint(
            model_name='onboardinganswer',
            constraint=models.UniqueConstraint(
                fields=['session', 'question_id'],
                name='nexus_onboarding_answer_session_question_uniq',
            ),
        ),
        migrations.AlterUniqueTogether(
            name='onboardinganswer',
            unique_together={('session', 'question_id')},
        ),
        migrations.CreateModel(
            name='BusinessProfile',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('session', models.OneToOneField(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='business_profile',
                    to='nexus_onboarding.onboardingsession',
                )),
                ('archetype', models.CharField(
                    choices=[
                        ('d2c_brand', 'D2C Brand'),
                        ('marketplace_seller', 'Marketplace Seller'),
                        ('wholesale_distributor', 'Wholesale Distributor'),
                        ('omnichannel_retail', 'Omnichannel Retail'),
                        ('dropshipper', 'Dropshipper'),
                        ('subscription_box', 'Subscription Box'),
                        ('unknown', 'Unknown'),
                    ],
                    default='unknown',
                    help_text='Detected business model archetype',
                    max_length=50,
                )),
                ('complexity_score', models.IntegerField(
                    default=0,
                    help_text='Computed 0-100 score; higher = more operational complexity',
                )),
                ('complexity_level', models.CharField(
                    choices=[
                        ('simple', 'Simple'),
                        ('moderate', 'Moderate'),
                        ('complex', 'Complex'),
                        ('enterprise', 'Enterprise'),
                    ],
                    default='simple',
                    max_length=20,
                )),
                ('channels_detected', models.JSONField(
                    default=list,
                    help_text='List of sales channel strings detected from answers',
                )),
                ('modules_activating', models.JSONField(
                    default=list,
                    help_text='Platform module keys to activate',
                )),
                ('insights', models.JSONField(
                    default=list,
                    help_text='List of human-readable insight strings shown to the merchant',
                )),
                ('sku_count_estimate', models.CharField(blank=True, max_length=20)),
                ('order_volume_estimate', models.CharField(blank=True, max_length=20)),
                ('warehouse_count', models.IntegerField(blank=True, null=True)),
                ('team_size', models.CharField(blank=True, max_length=20)),
                ('profile_data', models.JSONField(
                    default=dict,
                    help_text='Full profile payload for extensibility; mirrors all fields above',
                )),
                ('derived_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'app_label': 'nexus_onboarding',
            },
        ),
        migrations.CreateModel(
            name='ConfigurationPlan',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('session', models.OneToOneField(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='config_plan',
                    to='nexus_onboarding.onboardingsession',
                )),
                ('plan_data', models.JSONField(
                    default=dict,
                    help_text='Full plan JSON: {"groups": [...], "items": [...]}',
                )),
                ('total_steps', models.IntegerField(default=0)),
                ('auto_steps', models.IntegerField(
                    default=0,
                    help_text='Steps executed automatically without merchant input',
                )),
                ('input_steps', models.IntegerField(
                    default=0,
                    help_text='Steps that require merchant credentials or input',
                )),
                ('estimated_minutes', models.IntegerField(default=0)),
                ('status', models.CharField(
                    choices=[
                        ('PENDING', 'Pending'),
                        ('IN_PROGRESS', 'In Progress'),
                        ('COMPLETED', 'Completed'),
                        ('FAILED', 'Failed'),
                    ],
                    default='PENDING',
                    max_length=20,
                )),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('executed_at', models.DateTimeField(blank=True, null=True)),
            ],
            options={
                'app_label': 'nexus_onboarding',
            },
        ),
        migrations.CreateModel(
            name='ConfigurationStep',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('plan', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='steps',
                    to='nexus_onboarding.configurationplan',
                )),
                ('step_id', models.CharField(
                    help_text='Stable slug identifier for this step (e.g. "store_name", "tax_config")',
                    max_length=100,
                )),
                ('title', models.CharField(max_length=255)),
                ('group_name', models.CharField(max_length=100)),
                ('step_type', models.CharField(
                    help_text='e.g. settings, module_enable, integration_connect, workflow_create',
                    max_length=50,
                )),
                ('status', models.CharField(
                    choices=[
                        ('PENDING', 'Pending'),
                        ('RUNNING', 'Running'),
                        ('DONE', 'Done'),
                        ('ERROR', 'Error'),
                        ('WAITING_INPUT', 'Waiting for Input'),
                    ],
                    default='PENDING',
                    max_length=30,
                )),
                ('order', models.IntegerField(default=0)),
                ('step_data', models.JSONField(
                    default=dict,
                    help_text='Input parameters for this step',
                )),
                ('result_data', models.JSONField(
                    default=dict,
                    help_text='Output / error data written after execution',
                )),
                ('started_at', models.DateTimeField(blank=True, null=True)),
                ('completed_at', models.DateTimeField(blank=True, null=True)),
            ],
            options={
                'ordering': ['order'],
                'app_label': 'nexus_onboarding',
            },
        ),
    ]
