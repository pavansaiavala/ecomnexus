"""
Django signals for Phase 2 Workflow Automation.

Signals:
- WorkflowRule post_save: trigger version snapshot creation
"""

import logging
from django.db.models.signals import post_save
from django.dispatch import receiver

logger = logging.getLogger(__name__)


@receiver(post_save, sender='nexus_core.WorkflowRule')
def on_workflow_rule_save(sender, instance, created, **kwargs):
    """
    After a WorkflowRule is saved:
    1. Invalidate rule cache for this trigger_event
    2. Create a version snapshot asynchronously
    """
    from apps.nexus_core.services.event_bus import EventBus
    from apps.nexus_core.tasks import version_workflow_rule

    # Invalidate cache for this event type
    EventBus.invalidate_rule_cache(str(instance.tenant_id), instance.trigger_event)

    # Create version snapshot async
    version_workflow_rule.delay(str(instance.id), str(instance.tenant_id))
