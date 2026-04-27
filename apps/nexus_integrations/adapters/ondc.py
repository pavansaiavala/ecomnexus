from .base import BaseIntegrationAdapter


class ONDCAdapter(BaseIntegrationAdapter):
    """Adapter implementing ONDC Beckn protocol response envelopes."""

    def health_check(self) -> dict:
        return {'status': 'ok', 'adapter': 'ondc'}

    def _build_envelope(self, action: str, context: dict, message: dict) -> dict:
        """Build a standard ONDC response envelope."""
        response_context = dict(context)
        response_context['action'] = f'on_{action}'
        return {'context': response_context, 'message': message}

    def on_search(self, context: dict, catalog: dict) -> dict:
        """Return an ONDC on_search response with the provided catalog."""
        message = {'catalog': catalog}
        return self._build_envelope('search', context, message)

    def on_select(self, context: dict, order: dict) -> dict:
        """Return an ONDC on_select response with the selected order."""
        message = {'order': order}
        return self._build_envelope('select', context, message)

    def on_init(self, context: dict, order: dict) -> dict:
        """Return an ONDC on_init response with the initialized order."""
        message = {'order': order}
        return self._build_envelope('init', context, message)

    def on_confirm(self, context: dict, order: dict) -> dict:
        """Return an ONDC on_confirm response with the confirmed order."""
        message = {'order': order}
        return self._build_envelope('confirm', context, message)
