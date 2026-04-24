from rest_framework import serializers

from .models import (
    BusinessProfile,
    ConfigurationPlan,
    ConfigurationStep,
    OnboardingAnswer,
    OnboardingSession,
)


class OnboardingAnswerSerializer(serializers.ModelSerializer):
    """
    Used for both listing answers nested inside a session and for POST to submit
    a single answer. Only question_id, answer_value, and skipped are writable.
    """
    class Meta:
        model = OnboardingAnswer
        fields = ['id', 'question_id', 'answer_value', 'skipped', 'answered_at']
        read_only_fields = ['id', 'answered_at']


class OnboardingSessionSerializer(serializers.ModelSerializer):
    """
    Full session representation. answers list is read-only / nested.
    """
    answers = OnboardingAnswerSerializer(many=True, read_only=True)

    class Meta:
        model = OnboardingSession
        fields = [
            'id',
            'org_schema',
            'status',
            'current_question_id',
            'started_at',
            'completed_at',
            'completion_pct',
            'session_data',
            'answers',
        ]
        read_only_fields = ['id', 'started_at']


class BusinessProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = BusinessProfile
        fields = [
            'id',
            'session',
            'archetype',
            'complexity_score',
            'complexity_level',
            'channels_detected',
            'modules_activating',
            'insights',
            'sku_count_estimate',
            'order_volume_estimate',
            'warehouse_count',
            'team_size',
            'profile_data',
            'derived_at',
        ]
        read_only_fields = ['id', 'derived_at']


class ConfigurationStepSerializer(serializers.ModelSerializer):
    class Meta:
        model = ConfigurationStep
        fields = [
            'id',
            'step_id',
            'title',
            'group_name',
            'step_type',
            'status',
            'order',
            'step_data',
            'result_data',
            'started_at',
            'completed_at',
        ]
        read_only_fields = ['id', 'started_at', 'completed_at']


class ConfigurationPlanSerializer(serializers.ModelSerializer):
    """
    Full plan including nested steps list (read-only).
    """
    steps = ConfigurationStepSerializer(many=True, read_only=True)

    class Meta:
        model = ConfigurationPlan
        fields = [
            'id',
            'session',
            'plan_data',
            'total_steps',
            'auto_steps',
            'input_steps',
            'estimated_minutes',
            'status',
            'created_at',
            'executed_at',
            'steps',
        ]
        read_only_fields = ['id', 'created_at']


# ─── Request / action serializers ───────────────────────────────────────────

class ClassifyRequestSerializer(serializers.Serializer):
    """Validates the body of the classify endpoint. session_id is in the URL."""
    session_id = serializers.UUIDField(required=False)


class ExecuteStepSerializer(serializers.Serializer):
    """Validates the body of the execute-step endpoint."""
    step_id = serializers.CharField(max_length=100)
    credential_inputs = serializers.DictField(
        child=serializers.CharField(allow_blank=True),
        required=False,
        default=dict,
    )


class SubmitAnswerRequestSerializer(serializers.Serializer):
    """Validates a single answer submission."""
    question_id = serializers.CharField(max_length=100)
    answer_value = serializers.JSONField()
    skipped = serializers.BooleanField(default=False, required=False)
