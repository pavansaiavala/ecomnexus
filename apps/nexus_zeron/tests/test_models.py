import pytest

from apps.nexus_core.managers import set_current_tenant
from apps.nexus_core.tests.factories import TenantFactory
from apps.nexus_zeron.models import ZeronPrompt, ZeronRateLimit, ZeronTask

pytestmark = pytest.mark.django_db


class TestZeronTask:

    def test_create_task(self, public_tenant):
        tenant = TenantFactory()
        task = ZeronTask.objects.create(
            tenant=tenant,
            task_type='ndr_analysis',
            input_json={'awb': 'SR123', 'ndr_reason': 'Customer not available'},
            provider='OLLAMA',
            model='qwen2.5:7b',
            status='PENDING',
        )
        assert task.task_type == 'ndr_analysis'
        assert task.status == 'PENDING'
        assert task.total_tokens == 0

    def test_task_total_tokens(self, public_tenant):
        tenant = TenantFactory()
        task = ZeronTask.objects.create(
            tenant=tenant,
            task_type='fraud_analysis',
            input_json={'order_id': 'test'},
            provider='CLAUDE',
            model='claude-haiku-4-5-20251001',
            tokens_in=150,
            tokens_out=200,
            status='COMPLETED',
        )
        assert task.total_tokens == 350

    def test_task_tenant_isolation(self, public_tenant):
        t1 = TenantFactory()
        t2 = TenantFactory()
        ZeronTask.objects.create(
            tenant=t1, task_type='chat', input_json={},
            provider='OLLAMA', model='llama3.1:8b',
        )
        ZeronTask.objects.create(
            tenant=t2, task_type='chat', input_json={},
            provider='OLLAMA', model='llama3.1:8b',
        )

        set_current_tenant(t1)
        assert ZeronTask.objects.count() == 1


class TestZeronPrompt:

    def test_create_prompt(self, public_tenant):
        tenant = TenantFactory()
        prompt = ZeronPrompt.objects.create(
            tenant=tenant,
            task_type='ndr_analysis',
            version=1,
            system_prompt='You are an NDR analyst.',
            user_template='AWB: {awb}',
            output_schema_json={'type': 'object'},
            is_active=True,
        )
        assert prompt.is_active is True
        assert str(prompt) == 'ndr_analysis v1 (ACTIVE)'

    def test_unique_version_per_tenant_task(self, public_tenant):
        tenant = TenantFactory()
        ZeronPrompt.objects.create(
            tenant=tenant, task_type='fraud', version=1,
            system_prompt='v1', user_template='{input}',
        )
        with pytest.raises(Exception):
            ZeronPrompt.objects.create(
                tenant=tenant, task_type='fraud', version=1,
                system_prompt='duplicate', user_template='{input}',
            )


class TestZeronRateLimit:

    def test_create_rate_limit(self, public_tenant):
        from django.utils import timezone

        tenant = TenantFactory()
        rl = ZeronRateLimit.objects.create(
            tenant=tenant,
            window_start=timezone.now(),
            window_type='HOURLY',
            request_count=50,
            token_count=10000,
        )
        assert rl.request_count == 50
        assert rl.window_type == 'HOURLY'
