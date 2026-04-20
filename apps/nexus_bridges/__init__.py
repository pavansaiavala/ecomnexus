"""
nexus_bridges — shared backend API surface consumed by thin storefront
bridges (WooCommerce plugin, Shopify app, Webflow connector).

The Nexus platform is the source of truth. Each bridge is a thin client
that forwards platform-native events into Nexus and pulls authoritative
answers back out (eligibility, fraud score, rates, etc.).
"""
default_app_config = 'apps.nexus_bridges.apps.NexusBridgesConfig'
