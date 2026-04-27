"""E-Way Bill service unit tests — London School TDD (mock-first)."""
import pytest
from unittest.mock import patch, MagicMock, PropertyMock

from apps.nexus_bridges.services.eway_bill import (
    EWayBillService,
    EWayBillError,
    build_ewb_payload,
)


# ── build_ewb_payload tests ────────────────────────────────────────────────────

class TestBuildEwbPayload:
    def _make_order(self, grand_total_paise=500000, seller_state='27', buyer_state='07',
                    seller_gstin='GSTIN123', buyer_gstin=None):
        order = MagicMock()
        order.grand_total_paise = grand_total_paise
        order.seller_state_code = seller_state
        order.buyer_state_code = buyer_state
        order.seller_gstin = seller_gstin
        order.buyer_gstin = buyer_gstin
        return order

    def test_payload_has_doc_no(self):
        payload = build_ewb_payload(self._make_order(), 'INV-001')
        assert 'docNo' in payload
        assert payload['docNo'] == 'INV-001'

    def test_payload_has_from_state_code(self):
        payload = build_ewb_payload(self._make_order(), 'INV-001')
        assert 'fromStateCode' in payload
        assert payload['fromStateCode'] == 27

    def test_payload_has_to_state_code(self):
        payload = build_ewb_payload(self._make_order(), 'INV-001')
        assert 'toStateCode' in payload
        assert payload['toStateCode'] == 7

    def test_payload_total_value_is_rupees(self):
        order = self._make_order(grand_total_paise=500000)
        payload = build_ewb_payload(order, 'INV-001')
        assert 'totalValue' in payload
        assert payload['totalValue'] == 5000.0

    def test_payload_tot_inv_value_matches_total(self):
        order = self._make_order(grand_total_paise=100000)
        payload = build_ewb_payload(order, 'INV-001')
        assert payload['totInvValue'] == 1000.0

    def test_payload_supply_type_is_outward(self):
        payload = build_ewb_payload(self._make_order(), 'INV-001')
        assert payload['supplyType'] == 'O'

    def test_payload_doc_type_is_invoice(self):
        payload = build_ewb_payload(self._make_order(), 'INV-001')
        assert payload['docType'] == 'INV'

    def test_payload_buyer_gstin_none_uses_urp(self):
        order = self._make_order(buyer_gstin=None)
        payload = build_ewb_payload(order, 'INV-001')
        assert payload['toGstin'] == 'URP'

    def test_payload_buyer_gstin_present_used(self):
        order = self._make_order(buyer_gstin='BUYERGSTIN456')
        payload = build_ewb_payload(order, 'INV-001')
        assert payload['toGstin'] == 'BUYERGSTIN456'

    def test_payload_seller_gstin_used(self):
        order = self._make_order(seller_gstin='SELLERGSTIN789')
        payload = build_ewb_payload(order, 'INV-001')
        assert payload['fromGstin'] == 'SELLERGSTIN789'

    def test_payload_item_list_has_one_item(self):
        payload = build_ewb_payload(self._make_order(), 'INV-001')
        assert 'itemList' in payload
        assert len(payload['itemList']) == 1

    def test_payload_item_taxable_amount_in_rupees(self):
        order = self._make_order(grand_total_paise=250000)
        payload = build_ewb_payload(order, 'INV-001')
        assert payload['itemList'][0]['taxableAmount'] == 2500.0

    def test_payload_custom_hsn_code(self):
        order = self._make_order()
        payload = build_ewb_payload(order, 'INV-001', hsn_code='63053300')
        assert payload['itemList'][0]['hsnCode'] == '63053300'

    def test_payload_vehicle_type_is_regular(self):
        payload = build_ewb_payload(self._make_order(), 'INV-001')
        assert payload['vehicleType'] == 'R'


# ── EWayBillService._get_token tests ──────────────────────────────────────────

class TestEWayBillServiceToken:
    def test_token_returned_from_cache(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        with patch('django.core.cache.cache.get', return_value='cached_token'):
            token = svc._get_token()
        assert token == 'cached_token'

    def test_token_fetched_on_cache_miss(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        with patch('django.core.cache.cache.get', return_value=None):
            with patch('django.core.cache.cache.set') as mock_set:
                with patch('requests.post') as mock_post:
                    mock_post.return_value.json.return_value = {
                        'status': '1', 'authToken': 'fresh_token'
                    }
                    mock_post.return_value.raise_for_status = MagicMock()
                    token = svc._get_token()
        assert token == 'fresh_token'

    def test_token_stored_in_cache_after_fetch(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        with patch('django.core.cache.cache.get', return_value=None):
            with patch('django.core.cache.cache.set') as mock_set:
                with patch('requests.post') as mock_post:
                    mock_post.return_value.json.return_value = {
                        'status': '1', 'authToken': 'new_token'
                    }
                    mock_post.return_value.raise_for_status = MagicMock()
                    svc._get_token()
                mock_set.assert_called_once()
                call_args = mock_set.call_args[0]
                assert 'GSTIN27TEST' in call_args[0]
                assert call_args[1] == 'new_token'

    def test_token_auth_failure_raises_eway_bill_error(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        with patch('django.core.cache.cache.get', return_value=None):
            with patch('requests.post') as mock_post:
                mock_post.return_value.json.return_value = {
                    'status': '0', 'message': 'Invalid credentials'
                }
                mock_post.return_value.raise_for_status = MagicMock()
                with pytest.raises(EWayBillError, match='Auth failed'):
                    svc._get_token()


# ── EWayBillService.generate tests ────────────────────────────────────────────

class TestEWayBillServiceGenerate:
    def test_generate_raises_on_api_failure_status_zero(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        with patch.object(svc, '_get_token', return_value='tok'):
            with patch('requests.post') as mock_post:
                mock_post.return_value.json.return_value = {
                    'status': '0', 'message': 'Invalid GSTIN'
                }
                mock_post.return_value.raise_for_status = MagicMock()
                with pytest.raises(EWayBillError):
                    svc.generate({})

    def test_generate_returns_data_on_success(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        expected = {'status': '1', 'ewayBillNo': '123456789012'}
        with patch.object(svc, '_get_token', return_value='tok'):
            with patch('requests.post') as mock_post:
                mock_post.return_value.json.return_value = expected
                mock_post.return_value.raise_for_status = MagicMock()
                result = svc.generate({'docNo': 'INV-001'})
        assert result['ewayBillNo'] == '123456789012'

    def test_generate_posts_to_correct_endpoint(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        with patch.object(svc, '_get_token', return_value='tok'):
            with patch('requests.post') as mock_post:
                mock_post.return_value.json.return_value = {'status': '1'}
                mock_post.return_value.raise_for_status = MagicMock()
                svc.generate({})
        url = mock_post.call_args[0][0]
        assert 'genewaybill' in url

    def test_generate_sends_authtoken_header(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        with patch.object(svc, '_get_token', return_value='my_token'):
            with patch('requests.post') as mock_post:
                mock_post.return_value.json.return_value = {'status': '1'}
                mock_post.return_value.raise_for_status = MagicMock()
                svc.generate({})
        headers = mock_post.call_args[1]['headers']
        assert headers.get('authtoken') == 'my_token'


# ── EWayBillService.cancel tests ──────────────────────────────────────────────

class TestEWayBillServiceCancel:
    def test_cancel_posts_to_cancel_endpoint(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        with patch.object(svc, '_get_token', return_value='tok'):
            with patch('requests.post') as mock_post:
                mock_post.return_value.json.return_value = {'status': '1'}
                mock_post.return_value.raise_for_status = MagicMock()
                svc.cancel('123456789012', reason_code=2)
        url = mock_post.call_args[0][0]
        assert 'canEWBdetails' in url

    def test_cancel_sends_ewb_number(self):
        svc = EWayBillService('GSTIN27TEST', 'user', 'pass')
        with patch.object(svc, '_get_token', return_value='tok'):
            with patch('requests.post') as mock_post:
                mock_post.return_value.json.return_value = {'status': '1'}
                mock_post.return_value.raise_for_status = MagicMock()
                svc.cancel('999888777666')
        body = mock_post.call_args[1]['json']
        assert body['ewbNo'] == '999888777666'
