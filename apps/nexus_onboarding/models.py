import uuid

from django.db import models


# ─── Status / Choice constants ──────────────────────────────────────────────

SESSION_STATUS_CHOICES = [
    ('PENDING', 'Pending'),
    ('IN_PROGRESS', 'In Progress'),
    ('COMPLETED', 'Completed'),
    ('ABANDONED', 'Abandoned'),
]

ARCHETYPE_CHOICES = [
    ('d2c_brand', 'D2C Brand'),
    ('marketplace_seller', 'Marketplace Seller'),
    ('wholesale_distributor', 'Wholesale Distributor'),
    ('omnichannel_retail', 'Omnichannel Retail'),
    ('dropshipper', 'Dropshipper'),
    ('subscription_box', 'Subscription Box'),
    ('unknown', 'Unknown'),
]

COMPLEXITY_LEVEL_CHOICES = [
    ('simple', 'Simple'),
    ('moderate', 'Moderate'),
    ('complex', 'Complex'),
    ('enterprise', 'Enterprise'),
]

PLAN_STATUS_CHOICES = [
    ('PENDING', 'Pending'),
    ('IN_PROGRESS', 'In Progress'),
    ('COMPLETED', 'Completed'),
    ('FAILED', 'Failed'),
]

STEP_STATUS_CHOICES = [
    ('PENDING', 'Pending'),
    ('RUNNING', 'Running'),
    ('DONE', 'Done'),
    ('ERROR', 'Error'),
    ('WAITING_INPUT', 'Waiting for Input'),
]


# ─── OnboardingSession ──────────────────────────────────────────────────────

class OnboardingSession(models.Model):
    """
    Tracks a single guided onboarding conversation for one organisation.
    One session per org. Stores in-progress state and drives question flow.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_schema = models.CharField(
        max_length=63,
        db_index=True,
        help_text='django-tenants schema name for the org being onboarded',
    )
    status = models.CharField(
        max_length=20,
        choices=SESSION_STATUS_CHOICES,
        default='PENDING',
        db_index=True,
    )
    current_question_id = models.CharField(max_length=100, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    completion_pct = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=0,
        help_text='Percentage of questions answered (0.00 – 100.00)',
    )
    session_data = models.JSONField(
        default=dict,
        blank=True,
        help_text='Arbitrary extra session state; extensible for future needs',
    )

    class Meta:
        app_label = 'nexus_onboarding'
        ordering = ['-started_at']

    def __str__(self):
        return f'OnboardingSession {self.id} [{self.org_schema}] — {self.status}'


# ─── OnboardingAnswer ───────────────────────────────────────────────────────

class OnboardingAnswer(models.Model):
    """
    One row per question answered within an OnboardingSession.
    answer_value is a JSONField so it can store strings, lists, numbers, or null.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        OnboardingSession,
        on_delete=models.CASCADE,
        related_name='answers',
    )
    question_id = models.CharField(max_length=100, db_index=True)
    answer_value = models.JSONField(
        help_text='Flexible: can be a string, list, number, or null',
    )
    skipped = models.BooleanField(default=False)
    answered_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        app_label = 'nexus_onboarding'
        unique_together = [('session', 'question_id')]
        ordering = ['answered_at']

    def __str__(self):
        return f'{self.session_id} / {self.question_id}'


# ─── BusinessProfile ────────────────────────────────────────────────────────

class BusinessProfile(models.Model):
    """
    Derived classification of the business, computed from OnboardingAnswers.
    One-to-one with the session that produced it.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.OneToOneField(
        OnboardingSession,
        on_delete=models.CASCADE,
        related_name='business_profile',
    )
    archetype = models.CharField(
        max_length=50,
        choices=ARCHETYPE_CHOICES,
        default='unknown',
        help_text='Detected business model archetype',
    )
    complexity_score = models.IntegerField(
        default=0,
        help_text='Computed 0-100 score; higher = more operational complexity',
    )
    complexity_level = models.CharField(
        max_length=20,
        choices=COMPLEXITY_LEVEL_CHOICES,
        default='simple',
    )
    channels_detected = models.JSONField(
        default=list,
        help_text='List of sales channel strings detected from answers',
    )
    modules_activating = models.JSONField(
        default=list,
        help_text='Platform module keys to activate (e.g. "multi_warehouse", "channel_sync")',
    )
    insights = models.JSONField(
        default=list,
        help_text='List of human-readable insight strings shown to the merchant',
    )
    sku_count_estimate = models.CharField(max_length=20, blank=True)
    order_volume_estimate = models.CharField(max_length=20, blank=True)
    warehouse_count = models.IntegerField(null=True, blank=True)
    team_size = models.CharField(max_length=20, blank=True)
    profile_data = models.JSONField(
        default=dict,
        help_text='Full profile payload for extensibility; mirrors all fields above',
    )
    derived_at = models.DateTimeField(auto_now=True)

    class Meta:
        app_label = 'nexus_onboarding'

    def __str__(self):
        return f'BusinessProfile [{self.archetype}] score={self.complexity_score}'


# ─── ConfigurationPlan ──────────────────────────────────────────────────────

class ConfigurationPlan(models.Model):
    """
    The auto-generated platform setup plan produced after business classification.
    Holds the full plan JSON and aggregate step counts.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.OneToOneField(
        OnboardingSession,
        on_delete=models.CASCADE,
        related_name='config_plan',
    )
    plan_data = models.JSONField(
        default=dict,
        help_text='Full plan JSON: {"groups": [...], "items": [...]}',
    )
    total_steps = models.IntegerField(default=0)
    auto_steps = models.IntegerField(
        default=0,
        help_text='Steps executed automatically without merchant input',
    )
    input_steps = models.IntegerField(
        default=0,
        help_text='Steps that require merchant credentials or input',
    )
    estimated_minutes = models.IntegerField(default=0)
    status = models.CharField(
        max_length=20,
        choices=PLAN_STATUS_CHOICES,
        default='PENDING',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    executed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_onboarding'

    def __str__(self):
        return f'ConfigurationPlan for session {self.session_id} — {self.status}'


# ─── ConfigurationStep ──────────────────────────────────────────────────────

class ConfigurationStep(models.Model):
    """
    A single executable step within a ConfigurationPlan.
    Steps are executed in `order` sequence. Merchant-visible status tracks progress.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    plan = models.ForeignKey(
        ConfigurationPlan,
        on_delete=models.CASCADE,
        related_name='steps',
    )
    step_id = models.CharField(
        max_length=100,
        help_text='Stable slug identifier for this step (e.g. "store_name", "tax_config")',
    )
    title = models.CharField(max_length=255)
    group_name = models.CharField(max_length=100)
    step_type = models.CharField(
        max_length=50,
        help_text='e.g. settings, module_enable, integration_connect, workflow_create',
    )
    status = models.CharField(
        max_length=30,
        choices=STEP_STATUS_CHOICES,
        default='PENDING',
    )
    order = models.IntegerField(default=0)
    step_data = models.JSONField(
        default=dict,
        help_text='Input parameters for this step',
    )
    result_data = models.JSONField(
        default=dict,
        help_text='Output / error data written after execution',
    )
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = 'nexus_onboarding'
        ordering = ['order']

    def __str__(self):
        return f'[{self.status}] {self.title} (order={self.order})'
