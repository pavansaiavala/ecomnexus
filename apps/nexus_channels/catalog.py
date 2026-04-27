"""
Channel catalog metadata for the App Connections system.

Provides standardized metadata about supported channels including:
- Channel capabilities (what data can be synced)
- Authentication types (OAuth, API key, etc.)
- Required and optional credential fields
"""
from __future__ import annotations
from dataclasses import dataclass, field
from typing import List, Dict, Any, Optional


@dataclass
class CredentialField:
    """Definition of a credential input field."""
    key: str
    label: str
    type: str = 'text'  # text, password, url, select, textarea
    required: bool = True
    placeholder: str = ''
    help_text: str = ''
    options: List[Dict[str, str]] = field(default_factory=list)


@dataclass
class ChannelMetadata:
    """Complete metadata for a channel integration."""
    code: str
    name: str
    description: str
    auth_type: str  # 'oauth', 'api_key', 'basic', 'bearer'
    icon: str = ''

    # Capabilities
    supports_orders: bool = True
    supports_products: bool = True
    supports_inventory: bool = True
    supports_customers: bool = False
    supports_webhooks: bool = True
    supports_fulfillment: bool = True
    supports_pricing: bool = False

    # Auth fields
    credential_fields: List[CredentialField] = field(default_factory=list)

    # OAuth specific
    oauth_authorize_url: str = ''
    oauth_token_url: str = ''
    oauth_scopes: List[str] = field(default_factory=list)

    # Webflow bridge specific
    is_bridge_connection: bool = False
    bridge_url: str = ''

    # Sync settings
    default_sync_interval_minutes: int = 15
    max_sync_interval_minutes: int = 1440  # 24 hours
    supports_realtime: bool = False

    # Documentation
    setup_guide_url: str = ''
    api_docs_url: str = ''


# Channel catalog definition
CHANNEL_CATALOG: Dict[str, ChannelMetadata] = {
    'SHOPIFY': ChannelMetadata(
        code='SHOPIFY',
        name='Shopify',
        description='Connect your Shopify store to sync orders, products, and inventory.',
        auth_type='oauth',
        icon='shopify',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=True,
        supports_webhooks=True,
        supports_fulfillment=True,
        supports_pricing=True,
        credential_fields=[
            CredentialField(
                key='shop_url',
                label='Shop URL',
                type='url',
                required=True,
                placeholder='my-store.myshopify.com',
                help_text='Your Shopify store URL (without https://)'
            ),
            CredentialField(
                key='api_key',
                label='API Key',
                type='password',
                required=True,
                help_text='From Shopify Admin > Apps > Private apps'
            ),
            CredentialField(
                key='api_secret',
                label='API Secret',
                type='password',
                required=True,
                help_text='From Shopify Admin > Apps > Private apps'
            ),
        ],
        oauth_authorize_url='https://{shop}/admin/oauth/authorize',
        oauth_scopes=['read_orders', 'read_products', 'read_inventory', 'write_inventory'],
        default_sync_interval_minutes=15,
        supports_realtime=True,
    ),

    'WEBFLOW': ChannelMetadata(
        code='WEBFLOW',
        name='Webflow',
        description='Connect via Webflow Bridge for headless commerce integration.',
        auth_type='oauth',
        icon='webflow',
        supports_orders=True,
        supports_products=True,
        supports_inventory=False,
        supports_customers=True,
        supports_webhooks=True,
        supports_fulfillment=False,
        supports_pricing=True,
        is_bridge_connection=True,
        bridge_url='/api/bridges/webflow/connect/',
        credential_fields=[
            CredentialField(
                key='site_id',
                label='Site ID',
                type='text',
                required=True,
                help_text='Your Webflow site ID'
            ),
        ],
        oauth_authorize_url='https://webflow.com/oauth/authorize',
        oauth_scopes=['sites:read', 'collections:read', 'collections:write'],
    ),

    'WIX': ChannelMetadata(
        code='WIX',
        name='Wix',
        description='Connect your Wix store to sync orders and products.',
        auth_type='oauth',
        icon='wix',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=True,
        supports_webhooks=True,
        supports_fulfillment=True,
        credential_fields=[
            CredentialField(
                key='api_key',
                label='API Key',
                type='password',
                required=True,
                help_text='From Wix Dashboard > Settings > Developer Tools'
            ),
        ],
        oauth_authorize_url='https://www.wix.com/oauth/authorize',
        oauth_scopes=['site', 'stores'],
        supports_realtime=True,
    ),

    'HOSTINGER': ChannelMetadata(
        code='HOSTINGER',
        name='Hostinger',
        description='Connect your Hostinger eCommerce store.',
        auth_type='api_key',
        icon='hostinger',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=True,
        supports_webhooks=False,
        supports_fulfillment=False,
        credential_fields=[
            CredentialField(
                key='api_key',
                label='API Key',
                type='password',
                required=True,
                help_text='From Hostinger Dashboard > Integrations'
            ),
            CredentialField(
                key='store_url',
                label='Store URL',
                type='url',
                required=True,
                placeholder='yourstore.com',
                help_text='Your Hostinger store domain'
            ),
        ],
    ),

    'DUKAAN': ChannelMetadata(
        code='DUKAAN',
        name='Dukaan',
        description='Connect your Dukaan store for order and inventory sync.',
        auth_type='api_key',
        icon='dukaan',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=True,
        supports_webhooks=True,
        supports_fulfillment=True,
        credential_fields=[
            CredentialField(
                key='api_token',
                label='API Token',
                type='password',
                required=True,
                help_text='From Dukaan Dashboard > Settings > API'
            ),
            CredentialField(
                key='store_id',
                label='Store ID',
                type='text',
                required=True,
                help_text='Your Dukaan store ID'
            ),
        ],
    ),

    'AMAZON_SELLER': ChannelMetadata(
        code='AMAZON_SELLER',
        name='Amazon Seller Central',
        description='Connect Amazon Seller Central for order and inventory sync.',
        auth_type='api_key',
        icon='amazon',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=False,
        supports_webhooks=False,
        supports_fulfillment=True,
        credential_fields=[
            CredentialField(
                key='access_key',
                label='Access Key ID',
                type='password',
                required=True,
                help_text='From Amazon Seller Central > Settings > User Permissions'
            ),
            CredentialField(
                key='secret_key',
                label='Secret Key',
                type='password',
                required=True,
            ),
            CredentialField(
                key='marketplace_id',
                label='Marketplace ID',
                type='select',
                required=True,
                options=[
                    {'value': 'A21TJRUUN4KGV', 'label': 'India (IN)'},
                    {'value': 'ATVPDKIKX0DER', 'label': 'US (US)'},
                    {'value': 'A1F83G8C2ARO7P', 'label': 'UK (UK)'},
                    {'value': 'A13V1IB3VIYZZH', 'label': 'France (FR)'},
                ],
                help_text='Amazon marketplace identifier'
            ),
            CredentialField(
                key='seller_id',
                label='Seller ID',
                type='text',
                required=True,
                help_text='Your Amazon Seller ID'
            ),
        ],
    ),

    'FLIPKART': ChannelMetadata(
        code='FLIPKART',
        name='Flipkart',
        description='Connect Flipkart seller account for order management.',
        auth_type='api_key',
        icon='flipkart',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=False,
        supports_webhooks=False,
        supports_fulfillment=True,
        credential_fields=[
            CredentialField(
                key='api_key',
                label='API Key',
                type='password',
                required=True,
                help_text='From Flipkart Seller Hub > API Integration'
            ),
            CredentialField(
                key='api_secret',
                label='API Secret',
                type='password',
                required=True,
            ),
        ],
    ),

    'MEESHO': ChannelMetadata(
        code='MEESHO',
        name='Meesho',
        description='Connect Meesho supplier account for order sync.',
        auth_type='api_key',
        icon='meesho',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=False,
        supports_webhooks=False,
        supports_fulfillment=False,
        credential_fields=[
            CredentialField(
                key='api_key',
                label='API Key',
                type='password',
                required=True,
                help_text='From Meesho Supplier Panel > Settings > API'
            ),
        ],
    ),

    'JIOMART': ChannelMetadata(
        code='JIOMART',
        name='JioMart',
        description='Connect JioMart seller account.',
        auth_type='api_key',
        icon='jiomart',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=False,
        supports_webhooks=False,
        supports_fulfillment=True,
        credential_fields=[
            CredentialField(
                key='api_key',
                label='API Key',
                type='password',
                required=True,
                help_text='From JioMart Seller Portal'
            ),
            CredentialField(
                key='api_secret',
                label='API Secret',
                type='password',
                required=True,
            ),
        ],
    ),

    'MYNTRA': ChannelMetadata(
        code='MYNTRA',
        name='Myntra',
        description='Connect Myntra seller account for order management.',
        auth_type='api_key',
        icon='myntra',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=False,
        supports_webhooks=False,
        supports_fulfillment=True,
        credential_fields=[
            CredentialField(
                key='api_key',
                label='API Key',
                type='password',
                required=True,
                help_text='From Myntra Seller Portal'
            ),
            CredentialField(
                key='api_secret',
                label='API Secret',
                type='password',
                required=True,
            ),
        ],
    ),

    'EBAY': ChannelMetadata(
        code='EBAY',
        name='eBay',
        description='Connect eBay seller account.',
        auth_type='oauth',
        icon='ebay',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=True,
        supports_webhooks=True,
        supports_fulfillment=True,
        credential_fields=[
            CredentialField(
                key='client_id',
                label='Client ID (App ID)',
                type='text',
                required=True,
                help_text='From eBay Developer Dashboard'
            ),
            CredentialField(
                key='client_secret',
                label='Client Secret (Cert ID)',
                type='password',
                required=True,
            ),
            CredentialField(
                key='sandbox',
                label='Use Sandbox',
                type='select',
                required=False,
                options=[
                    {'value': 'false', 'label': 'Production'},
                    {'value': 'true', 'label': 'Sandbox'},
                ],
            ),
        ],
        oauth_authorize_url='https://auth.ebay.com/oauth2/authorize',
        oauth_scopes=['sell.inventory', 'sell.fulfillment', 'sell.marketing'],
    ),

    'FACEBOOK': ChannelMetadata(
        code='FACEBOOK',
        name='Facebook / Meta',
        description='Connect Facebook Commerce for order sync.',
        auth_type='oauth',
        icon='facebook',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=True,
        supports_webhooks=True,
        supports_fulfillment=True,
        credential_fields=[
            CredentialField(
                key='app_id',
                label='App ID',
                type='text',
                required=True,
            ),
            CredentialField(
                key='app_secret',
                label='App Secret',
                type='password',
                required=True,
            ),
            CredentialField(
                key='page_id',
                label='Page ID',
                type='text',
                required=True,
                help_text='Facebook Page ID for your store'
            ),
        ],
        oauth_authorize_url='https://www.facebook.com/dialog/oauth',
        oauth_scopes=['catalog_management', 'business_management'],
    ),

    'INSTAGRAM': ChannelMetadata(
        code='INSTAGRAM',
        name='Instagram Shopping',
        description='Connect Instagram Shopping for order sync.',
        auth_type='oauth',
        icon='instagram',
        supports_orders=True,
        supports_products=True,
        supports_inventory=True,
        supports_customers=True,
        supports_webhooks=False,
        supports_fulfillment=False,
        credential_fields=[
            CredentialField(
                key='app_id',
                label='App ID',
                type='text',
                required=True,
            ),
            CredentialField(
                key='app_secret',
                label='App Secret',
                type='password',
                required=True,
            ),
        ],
        oauth_authorize_url='https://www.facebook.com/dialog/oauth',
        oauth_scopes=['instagram_shopping_tag_product'],
    ),

    'WHATSAPP': ChannelMetadata(
        code='WHATSAPP',
        name='WhatsApp Business',
        description='Connect WhatsApp Business API for notifications and orders.',
        auth_type='api_key',
        icon='whatsapp',
        supports_orders=True,
        supports_products=False,
        supports_inventory=False,
        supports_customers=True,
        supports_webhooks=True,
        supports_fulfillment=False,
        credential_fields=[
            CredentialField(
                key='access_token',
                label='Access Token',
                type='password',
                required=True,
                help_text='From WhatsApp Business Manager'
            ),
            CredentialField(
                key='phone_number_id',
                label='Phone Number ID',
                type='text',
                required=True,
            ),
            CredentialField(
                key='business_account_id',
                label='Business Account ID',
                type='text',
                required=True,
            ),
            CredentialField(
                key='webhook_verify_token',
                label='Webhook Verify Token',
                type='password',
                required=True,
                help_text='Token for webhook verification'
            ),
        ],
    ),
}


def get_channel_metadata(channel_code: str) -> Optional[ChannelMetadata]:
    """Get metadata for a specific channel."""
    return CHANNEL_CATALOG.get(channel_code.upper())


def list_channels() -> List[ChannelMetadata]:
    """List all available channels."""
    return list(CHANNEL_CATALOG.values())


def to_dict(metadata: ChannelMetadata) -> Dict[str, Any]:
    """Convert ChannelMetadata to a dictionary for JSON serialization."""
    return {
        'code': metadata.code,
        'name': metadata.name,
        'description': metadata.description,
        'auth_type': metadata.auth_type,
        'icon': metadata.icon,
        'capabilities': {
            'orders': metadata.supports_orders,
            'products': metadata.supports_products,
            'inventory': metadata.supports_inventory,
            'customers': metadata.supports_customers,
            'webhooks': metadata.supports_webhooks,
            'fulfillment': metadata.supports_fulfillment,
            'pricing': metadata.supports_pricing,
        },
        'credential_fields': [
            {
                'key': f.key,
                'label': f.label,
                'type': f.type,
                'required': f.required,
                'placeholder': f.placeholder,
                'help_text': f.help_text,
                'options': f.options,
            }
            for f in metadata.credential_fields
        ],
        'is_bridge_connection': metadata.is_bridge_connection,
        'bridge_url': metadata.bridge_url,
        'default_sync_interval_minutes': metadata.default_sync_interval_minutes,
        'supports_realtime': metadata.supports_realtime,
        'oauth': {
            'authorize_url': metadata.oauth_authorize_url,
            'token_url': metadata.oauth_token_url,
            'scopes': metadata.oauth_scopes,
        } if metadata.auth_type == 'oauth' else None,
    }
