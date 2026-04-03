from django.contrib import admin

from .models import AIOverride, Ticket, TicketContext


class TicketContextInline(admin.StackedInline):
    model = TicketContext
    extra = 0
    readonly_fields = ['context_json', 'created_at']


class AIOverrideInline(admin.TabularInline):
    model = AIOverride
    extra = 0
    readonly_fields = ['original_verdict', 'operator_choice', 'reason', 'created_at']


@admin.register(Ticket)
class TicketAdmin(admin.ModelAdmin):
    list_display = [
        'type', 'priority', 'status', 'ai_verdict', 'ai_confidence',
        'reference_id', 'tenant', 'created_at',
    ]
    list_filter = ['type', 'priority', 'status']
    search_fields = ['reference_id', 'ai_verdict', 'ai_reasoning']
    readonly_fields = [
        'ai_verdict', 'ai_confidence', 'ai_reasoning', 'ai_flags_json',
        'zeron_task', 'resolved_at', 'resolved_by', 'created_at', 'updated_at',
    ]
    inlines = [TicketContextInline, AIOverrideInline]


@admin.register(TicketContext)
class TicketContextAdmin(admin.ModelAdmin):
    list_display = ['ticket', 'tenant', 'created_at']
    readonly_fields = ['context_json', 'created_at', 'updated_at']


@admin.register(AIOverride)
class AIOverrideAdmin(admin.ModelAdmin):
    list_display = [
        'ticket', 'original_verdict', 'operator_choice', 'tenant', 'created_at',
    ]
    search_fields = ['original_verdict', 'operator_choice', 'reason']
    readonly_fields = ['created_at', 'updated_at']
