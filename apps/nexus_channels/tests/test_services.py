"""
Unit tests for sync engine services.
"""
from __future__ import annotations

from decimal import Decimal
from unittest.mock import MagicMock, patch

from django.test import TestCase

from apps.nexus_channels.models import ChannelConnection, ChannelPricingRule, SyncJob
from apps.nexus_channels.schemas import UnifiedProduct, Pricing, Compliance
from apps.nexus_channels.services.inventory_sync import InventorySyncService
from apps.nexus_channels.services.product_sync import ProductSyncService
from apps.nexus_channels.models import ChannelSKUMapping
from apps.nexus_channels.services.sku_mapper import SKUMapper, SKUMappingNotFound
from apps.nexus_channels.services.transformer import PricingTransformer, ProductTransformer


class TestSKUMapper(TestCase):
    def setUp(self):
        self.connection = MagicMock()
        self.mapper = SKUMapper(self.connection)

    @patch('apps.nexus_channels.services.sku_mapper.ChannelSKUMapping.objects')
    def test_channel_to_nexus_found(self, mock_qs):
        mock_qs.get.return_value = MagicMock(nexus_variant_id='uuid-123')
        result = self.mapper.channel_to_nexus('B09XYZ123')
        self.assertEqual(result, 'uuid-123')

    @patch('apps.nexus_channels.services.sku_mapper.ChannelSKUMapping.objects')
    def test_channel_to_nexus_not_found(self, mock_qs):
        mock_qs.get.side_effect = ChannelSKUMapping.DoesNotExist()
        with self.assertRaises(SKUMappingNotFound):
            self.mapper.channel_to_nexus('UNKNOWN')


class TestPricingTransformer(TestCase):
    def setUp(self):
        self.tenant = MagicMock()

    def test_calculate_channel_price_with_markup(self):
        from apps.nexus_channels.models import ChannelPricingRule
        rule = ChannelPricingRule(
            commission_rate_pct=Decimal('10.00'),
            markup_pct=Decimal('20.00'),
            min_price_paise=5000,
        )
        # 10000 * 1.20 = 12000
        self.assertEqual(rule.calculate_channel_price(10000), 12000)

    def test_calculate_channel_price_no_rule(self):
        # When no rule exists, PricingTransformer returns base price
        # Test the model method directly without DB
        from apps.nexus_channels.models import ChannelPricingRule
        rule = ChannelPricingRule(
            commission_rate_pct=Decimal('0'),
            markup_pct=Decimal('0'),
        )
        self.assertEqual(rule.calculate_channel_price(10000), 10000)


class TestProductTransformer(TestCase):
    def test_to_channel_payload(self):
        product = UnifiedProduct(
            sku='TSHIRT-001',
            name='Cotton T-Shirt',
            description='Comfortable cotton tee',
            pricing=Pricing(mrp_paise=99900, cost_price_paise=40000),
            compliance=Compliance(hsn_code='6109'),
        )
        payload = ProductTransformer.to_channel_payload(product, 'SHOPIFY')
        self.assertEqual(payload.channel_sku, 'TSHIRT-001')
        self.assertEqual(payload.name, 'Cotton T-Shirt')
        self.assertEqual(payload.price_paise, 99900)


class TestProductSyncService(TestCase):
    def setUp(self):
        self.tenant = MagicMock()
        self.service = ProductSyncService(self.tenant)

    @patch('apps.nexus_channels.services.product_sync.ProductSyncService._get_adapter_class')
    def test_sync_product_no_connections(self, mock_get_adapter):
        mock_get_adapter.return_value = None
        product = UnifiedProduct(
            sku='TEST-001',
            name='Test Product',
            pricing=Pricing(mrp_paise=10000, cost_price_paise=5000),
        )
        with patch('apps.nexus_channels.models.ChannelConnection.objects.filter') as mock_filter:
            mock_filter.return_value = []
            results = self.service.sync_product(product)
            self.assertEqual(results, {})


class TestInventorySyncService(TestCase):
    def setUp(self):
        self.tenant = MagicMock()
        self.service = InventorySyncService(self.tenant)

    @patch('apps.nexus_channels.services.inventory_sync.InventorySyncService._get_available_qty')
    @patch('apps.nexus_channels.services.inventory_sync.InventorySyncService._get_adapter_class')
    def test_push_inventory_no_connections(self, mock_get_adapter, mock_get_qty):
        mock_get_qty.return_value = 100
        mock_get_adapter.return_value = None
        with patch('apps.nexus_channels.models.ChannelConnection.objects.filter') as mock_filter:
            mock_filter.return_value = []
            results = self.service.push_inventory('SKU-001')
            self.assertEqual(results, {})


class TestSyncJobModel(TestCase):
    def test_calculate_channel_price(self):
        rule = ChannelPricingRule(
            commission_rate_pct=Decimal('10.00'),
            markup_pct=Decimal('20.00'),
            min_price_paise=5000,
        )
        # 10000 * 1.20 = 12000
        self.assertEqual(rule.calculate_channel_price(10000), 12000)

    def test_calculate_channel_price_with_min(self):
        rule = ChannelPricingRule(
            commission_rate_pct=Decimal('0'),
            markup_pct=Decimal('0'),
            min_price_paise=8000,
        )
        # 5000 < 8000 min → 8000
        self.assertEqual(rule.calculate_channel_price(5000), 8000)

    def test_calculate_channel_price_with_max(self):
        rule = ChannelPricingRule(
            commission_rate_pct=Decimal('0'),
            markup_pct=Decimal('50.00'),
            max_price_paise=12000,
        )
        # 10000 * 1.50 = 15000 > 12000 max → 12000
        self.assertEqual(rule.calculate_channel_price(10000), 12000)
