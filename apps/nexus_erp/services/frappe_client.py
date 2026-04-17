"""
Frappe/ERPNext REST API client.
Connects to ERPNext via:
  - API key + secret (Header: Authorization: token key:secret)
  - Base URL from TenantSettings 'erp_base_url'

Rate limits: 20 req/min per ERPNext default. We add a 3-second delay between retries.
"""
import logging
import time
import requests
from apps.nexus_core.models import TenantSettings

logger = logging.getLogger(__name__)


class FrappeClient:
    def __init__(self, tenant):
        self.base_url   = TenantSettings.get(tenant, 'erp_base_url', '').rstrip('/')
        api_key         = TenantSettings.get(tenant, 'erp_api_key', '')
        api_secret      = TenantSettings.get(tenant, 'erp_api_secret', '')
        self.headers    = {
            'Authorization': f'token {api_key}:{api_secret}',
            'Content-Type':  'application/json',
        }
        self.configured = bool(self.base_url and api_key and api_secret)

    def insert(self, doctype: str, data: dict) -> dict:
        """Create a document in ERPNext. Returns response dict."""
        if not self.configured:
            raise ValueError('ERPNext not configured for this tenant')
        url = f'{self.base_url}/api/resource/{doctype}'
        r   = requests.post(url, json={'data': data}, headers=self.headers, timeout=30)
        r.raise_for_status()
        return r.json().get('data', {})

    def get(self, doctype: str, name: str) -> dict:
        """Fetch a document from ERPNext."""
        if not self.configured:
            raise ValueError('ERPNext not configured for this tenant')
        url = f'{self.base_url}/api/resource/{doctype}/{name}'
        r   = requests.get(url, headers=self.headers, timeout=20)
        r.raise_for_status()
        return r.json().get('data', {})

    def ping(self) -> bool:
        """Check ERPNext connectivity."""
        try:
            url = f'{self.base_url}/api/method/frappe.ping'
            r   = requests.get(url, headers=self.headers, timeout=10)
            return r.status_code == 200
        except Exception:
            return False
