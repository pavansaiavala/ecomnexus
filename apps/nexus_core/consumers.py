"""
WebSocket consumer for real-time dashboard KPI updates.
Clients connect to: ws://nexus.example.com/ws/dashboard/?token=<JWT>

On connect: join group 'dashboard_{tenant_id}', send current KPI snapshot.
On kpi.update event: broadcast to all connected clients for the tenant.
"""
import json
import logging
from channels.generic.websocket import AsyncWebsocketConsumer

logger = logging.getLogger(__name__)


class DashboardConsumer(AsyncWebsocketConsumer):

    async def connect(self):
        # Validate JWT from query string
        token = self._get_token()
        tenant_id = await self._verify_token(token)
        if not tenant_id:
            await self.close(code=4001)
            return

        self.tenant_id  = tenant_id
        self.group_name = f'dashboard_{tenant_id}'

        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

        # Send current snapshot on connect
        await self._send_current_snapshot()

    async def disconnect(self, close_code):
        if hasattr(self, 'group_name'):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive(self, text_data=None, bytes_data=None):
        # Clients can request a refresh
        try:
            data = json.loads(text_data or '{}')
            if data.get('type') == 'request_refresh':
                await self._send_current_snapshot()
        except Exception:
            pass

    async def kpi_update(self, event):
        """Called by channel layer when kpi.update is sent to group."""
        await self.send(text_data=json.dumps({
            'type': 'kpi_update',
            'kpis': event['kpis'],
        }))

    def _get_token(self) -> str:
        query_string = self.scope.get('query_string', b'').decode()
        for part in query_string.split('&'):
            if part.startswith('token='):
                return part[6:]
        return ''

    async def _verify_token(self, token: str) -> str | None:
        """Verify JWT and return tenant_id. Returns None if invalid."""
        from channels.db import database_sync_to_async
        return await database_sync_to_async(self._sync_verify_token)(token)

    @staticmethod
    def _sync_verify_token(token: str) -> str | None:
        try:
            from rest_framework_simplejwt.tokens import AccessToken
            decoded = AccessToken(token)
            return str(decoded.get('tenant_id', ''))
        except Exception:
            return None

    async def _send_current_snapshot(self):
        """Send the latest KPI snapshot to this client."""
        from channels.db import database_sync_to_async

        @database_sync_to_async
        def get_snapshot():
            from apps.nexus_finance.models import DashboardKPISnapshot
            from django.utils import timezone
            snap = DashboardKPISnapshot.objects.filter(
                tenant_id=self.tenant_id, snapshot_type='DAILY',
                snapshot_date=timezone.now().date(),
            ).first()
            return snap.kpis_json if snap else {}

        kpis = await get_snapshot()
        await self.send(text_data=json.dumps({'type': 'kpi_snapshot', 'kpis': kpis}))
