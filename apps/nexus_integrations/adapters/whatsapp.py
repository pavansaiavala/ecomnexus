import logging

import requests

from .base import BaseIntegrationAdapter

logger = logging.getLogger('nexus.integrations.whatsapp')


class WhatsAppAdapter(BaseIntegrationAdapter):
    """Adapter for WhatsApp Cloud API (Meta Graph API v18.0)."""

    GRAPH_URL = 'https://graph.facebook.com/v18.0'

    def health_check(self) -> dict:
        return {'status': 'ok', 'adapter': 'whatsapp'}

    def send_message(self, phone: str, template_name: str, params: list[str]) -> dict:
        """
        Send a WhatsApp template message to a phone number.

        Config keys required: phone_number_id, access_token
        """
        phone_number_id = self.config.get('phone_number_id', '')
        access_token = self.config.get('access_token', '')
        url = f'{self.GRAPH_URL}/{phone_number_id}/messages'

        components = []
        if params:
            parameters = [{'type': 'text', 'text': p} for p in params]
            components.append({'type': 'body', 'parameters': parameters})

        payload = {
            'messaging_product': 'whatsapp',
            'to': phone,
            'type': 'template',
            'template': {
                'name': template_name,
                'language': {'code': self.config.get('language_code', 'en_US')},
                'components': components,
            },
        }

        try:
            resp = requests.post(
                url,
                json=payload,
                headers={
                    'Authorization': f'Bearer {access_token}',
                    'Content-Type': 'application/json',
                },
                timeout=self.config.get('timeout_seconds', 15),
            )
            resp.raise_for_status()
            return resp.json()
        except requests.RequestException as exc:
            logger.error('WhatsApp send_message failed', exc_info=exc)
            return {'status': 'error', 'error': str(exc)}

    def verify_webhook(self, token: str, challenge: str) -> str | None:
        """
        Validate the webhook verification token from Meta.
        Returns the challenge string if valid, otherwise None.
        """
        expected_token = self.config.get('webhook_verify_token', '')
        if token == expected_token:
            return challenge
        return None

    def parse_webhook(self, payload: dict) -> list[dict]:
        """
        Extract message events from a WhatsApp webhook payload envelope.
        Returns a list of message event dicts.
        """
        events = []
        try:
            entries = payload.get('entry', [])
            for entry in entries:
                for change in entry.get('changes', []):
                    value = change.get('value', {})
                    messages = value.get('messages', [])
                    contacts = {
                        c['wa_id']: c.get('profile', {}).get('name', '')
                        for c in value.get('contacts', [])
                    }
                    metadata = value.get('metadata', {})
                    for msg in messages:
                        events.append({
                            'message_id': msg.get('id'),
                            'from': msg.get('from'),
                            'contact_name': contacts.get(msg.get('from', ''), ''),
                            'timestamp': msg.get('timestamp'),
                            'type': msg.get('type'),
                            'text': msg.get('text', {}).get('body', ''),
                            'phone_number_id': metadata.get('phone_number_id', ''),
                        })
        except (KeyError, TypeError) as exc:
            logger.warning('WhatsApp parse_webhook error', exc_info=exc)
        return events
