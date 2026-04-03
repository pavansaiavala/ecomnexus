
from apps.nexus_tickets.services.prompts import TICKET_PROMPTS, get_prompt_for_type


class TestPrompts:

    def test_all_ticket_types_have_prompts(self):
        expected_types = {'NDR', 'RETURN', 'FRAUD', 'INVENTORY', 'RECONCILIATION', 'SLA', 'COMPLAINT'}
        assert expected_types.issubset(set(TICKET_PROMPTS.keys()))

    def test_prompt_has_required_fields(self):
        for ticket_type, prompt in TICKET_PROMPTS.items():
            assert 'system_prompt' in prompt, f"{ticket_type} missing system_prompt"
            assert 'user_template' in prompt, f"{ticket_type} missing user_template"
            assert len(prompt['system_prompt']) > 50, f"{ticket_type} system_prompt too short"

    def test_prompts_request_json_output(self):
        for ticket_type, prompt in TICKET_PROMPTS.items():
            assert 'JSON' in prompt['system_prompt'], f"{ticket_type} doesn't request JSON output"

    def test_prompts_include_verdict_field(self):
        for ticket_type, prompt in TICKET_PROMPTS.items():
            assert 'verdict' in prompt['system_prompt'], f"{ticket_type} missing verdict in schema"

    def test_prompts_include_confidence_field(self):
        for ticket_type, prompt in TICKET_PROMPTS.items():
            assert 'confidence' in prompt['system_prompt'], f"{ticket_type} missing confidence"

    def test_get_prompt_returns_correct_type(self):
        prompt = get_prompt_for_type('NDR')
        assert 'NDR' in prompt['system_prompt']

    def test_get_prompt_unknown_type_returns_fallback(self):
        prompt = get_prompt_for_type('UNKNOWN_TYPE')
        assert prompt is not None
        assert 'system_prompt' in prompt
