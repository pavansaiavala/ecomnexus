from rest_framework import serializers

from apps.nexus_core.utils.sanitizer import sanitize_plain

from .models import AIOverride, Ticket, TicketContext


class TicketContextSerializer(serializers.ModelSerializer):
    class Meta:
        model = TicketContext
        fields = ['id', 'ticket', 'context_json', 'created_at']
        read_only_fields = ['id', 'created_at']


class TicketSerializer(serializers.ModelSerializer):
    context = TicketContextSerializer(read_only=True)
    is_low_confidence = serializers.BooleanField(read_only=True)

    class Meta:
        model = Ticket
        fields = [
            'id', 'tenant', 'type', 'priority', 'status', 'reference_id',
            'ai_verdict', 'ai_confidence', 'ai_reasoning', 'ai_flags_json',
            'zeron_task', 'operator_action', 'override_reason',
            'resolved_at', 'resolved_by', 'is_low_confidence',
            'context', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'tenant', 'ai_verdict', 'ai_confidence', 'ai_reasoning',
            'ai_flags_json', 'zeron_task', 'resolved_at', 'resolved_by',
            'created_at', 'updated_at',
        ]


class TicketListSerializer(serializers.ModelSerializer):
    is_low_confidence = serializers.BooleanField(read_only=True)

    class Meta:
        model = Ticket
        fields = [
            'id', 'type', 'priority', 'status', 'reference_id',
            'ai_verdict', 'ai_confidence', 'is_low_confidence',
            'created_at',
        ]


class TicketCreateSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=Ticket.TYPE_CHOICES)
    priority = serializers.ChoiceField(choices=Ticket.PRIORITY_CHOICES, default='MEDIUM')
    reference_id = serializers.CharField(max_length=36, required=False, default='')
    context_json = serializers.JSONField(required=False, default=dict)


class TicketConfirmSerializer(serializers.Serializer):
    operator_action = serializers.CharField()

    def validate_operator_action(self, value):
        return sanitize_plain(value)


class TicketOverrideSerializer(serializers.Serializer):
    operator_action = serializers.CharField()
    override_reason = serializers.CharField()

    def validate_operator_action(self, value):
        return sanitize_plain(value)

    def validate_override_reason(self, value):
        return sanitize_plain(value)


class AIOverrideSerializer(serializers.ModelSerializer):
    class Meta:
        model = AIOverride
        fields = [
            'id', 'ticket', 'original_verdict', 'operator_choice',
            'reason', 'created_at',
        ]
        read_only_fields = fields
