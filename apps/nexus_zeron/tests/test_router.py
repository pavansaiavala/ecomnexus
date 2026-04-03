import pytest

from apps.nexus_zeron.services.router import TASK_ROUTING, get_route

pytestmark = pytest.mark.django_db


class TestRouter:

    def test_ndr_routes_to_ollama(self):
        provider, model = get_route('ndr_analysis')
        assert provider == 'OLLAMA'
        assert model == 'qwen2.5:7b'

    def test_fraud_routes_to_claude(self):
        provider, model = get_route('fraud_analysis')
        assert provider == 'CLAUDE'
        assert model == 'claude-haiku-4-5-20251001'

    def test_product_description_routes_to_gemini(self):
        provider, model = get_route('product_description')
        assert provider == 'GEMINI'
        assert model == 'gemini-2.0-flash'

    def test_unknown_task_defaults_to_ollama(self):
        provider, model = get_route('unknown_task_xyz')
        assert provider == 'OLLAMA'

    def test_all_task_types_have_valid_providers(self):
        valid_providers = {'OLLAMA', 'CLAUDE', 'GEMINI'}
        for task_type, (provider, model) in TASK_ROUTING.items():
            assert provider in valid_providers, f"{task_type} has invalid provider {provider}"
            assert model, f"{task_type} has empty model"
