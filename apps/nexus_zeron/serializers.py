from rest_framework import serializers

from .models import AIDecisionLog, ZeronPrompt, ZeronRateLimit, ZeronTask


class ZeronTaskSerializer(serializers.ModelSerializer):
    total_tokens = serializers.IntegerField(read_only=True)

    class Meta:
        model = ZeronTask
        fields = [
            'id', 'tenant', 'task_type', 'input_json', 'output_json',
            'provider', 'model', 'tokens_in', 'tokens_out', 'total_tokens',
            'latency_ms', 'status', 'error_message', 'prompt',
            'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'output_json', 'provider', 'model',
            'tokens_in', 'tokens_out', 'latency_ms', 'status',
            'error_message', 'prompt', 'created_at', 'updated_at',
        ]


class ZeronTaskCreateSerializer(serializers.Serializer):
    task_type = serializers.CharField(max_length=100)
    input_json = serializers.JSONField()


class ZeronPromptSerializer(serializers.ModelSerializer):
    class Meta:
        model = ZeronPrompt
        fields = [
            'id', 'tenant', 'task_type', 'version', 'system_prompt',
            'user_template', 'output_schema_json', 'is_active',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'tenant', 'created_at', 'updated_at']


class ZeronRateLimitSerializer(serializers.ModelSerializer):
    class Meta:
        model = ZeronRateLimit
        fields = [
            'tenant', 'window_start', 'window_type',
            'request_count', 'token_count',
        ]
        read_only_fields = fields


class ZeronUsageSerializer(serializers.Serializer):
    hourly_requests = serializers.IntegerField()
    hourly_limit = serializers.IntegerField()
    daily_tokens = serializers.IntegerField()
    daily_token_limit = serializers.IntegerField()


class AIDecisionLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AIDecisionLog
        fields = [
            'id', 'tenant', 'entity_type', 'entity_id', 'task',
            'ai_verdict', 'ai_confidence', 'ai_reasoning',
            'decision_outcome', 'operator', 'operator_choice',
            'operator_notes', 'decided_at', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'entity_type', 'entity_id', 'task',
            'ai_verdict', 'ai_confidence', 'ai_reasoning', 'created_at', 'updated_at',
        ]
