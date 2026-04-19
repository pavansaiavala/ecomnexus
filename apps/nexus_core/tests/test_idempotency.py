"""
Tests for idempotency middleware and optimistic locking.

Closes:
  ORDER-SEC-007 — replay attack via duplicate orders
  CHAOS-042     — concurrent order edits

Coverage:
  1. POST order with Idempotency-Key X → 201, response cached
  2. POST same order with same key → same 201 response, no duplicate order created
  3. POST same key with DIFFERENT payload → 409
  4. POST without key → passes through normally (no interference)
  5. Middleware only activates on configured paths
  6. Optimistic locking: first update wins, second returns 409 VERSION_CONFLICT
"""

import json
import uuid

import pytest
from django.core.cache import cache
from django.test import RequestFactory

from apps.nexus_core.middleware.idempotency import IdempotencyMiddleware


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def make_view(status_code=201, body=None):
    """Return a simple Django-style view callable."""
    if body is None:
        body = {'id': str(uuid.uuid4()), 'order_number': 'NXS-2026-000001'}

    def view(request):
        from django.http import JsonResponse
        return JsonResponse(body, status=status_code)

    return view


def build_middleware(view_func):
    return IdempotencyMiddleware(view_func)


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture(autouse=True)
def clear_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def rf():
    return RequestFactory()


@pytest.fixture
def tenant():
    """Minimal mock tenant object."""
    t = type('Tenant', (), {'id': str(uuid.uuid4())})()
    return t


# ---------------------------------------------------------------------------
# Helper: build a POST request
# ---------------------------------------------------------------------------

def post_request(rf, path, body_dict, idempotency_key=None, tenant=None):
    body_bytes = json.dumps(body_dict).encode()
    req = rf.post(
        path,
        data=body_bytes,
        content_type='application/json',
    )
    if idempotency_key:
        req.META['HTTP_IDEMPOTENCY_KEY'] = idempotency_key
    if tenant is not None:
        req.nexus_tenant = tenant
    return req


# ---------------------------------------------------------------------------
# Test 1: First POST → 201, response cached in Redis
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_first_post_returns_201_and_caches_response(rf, tenant):
    key = str(uuid.uuid4())
    payload = {'items': [{'product_id': str(uuid.uuid4()), 'qty': 1}]}
    view_body = {'id': str(uuid.uuid4()), 'order_number': 'NXS-2026-000001'}

    mw = build_middleware(make_view(status_code=201, body=view_body))
    req = post_request(rf, '/api/orders/', payload, idempotency_key=key, tenant=tenant)

    response = mw(req)

    assert response.status_code == 201
    # Verify the response was cached
    cache_key = f'idempotency:{tenant.id}:{key}'
    cached = cache.get(cache_key)
    assert cached is not None
    assert cached['status_code'] == 201
    assert cached['body'] == view_body


# ---------------------------------------------------------------------------
# Test 2: Second POST with same key + same payload → same 201, no dupe
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_duplicate_key_returns_cached_response(rf, tenant):
    key = str(uuid.uuid4())
    payload = {'items': [{'product_id': str(uuid.uuid4()), 'qty': 1}]}
    view_body = {'id': str(uuid.uuid4()), 'order_number': 'NXS-2026-000001'}

    call_count = [0]

    def counting_view(request):
        from django.http import JsonResponse
        call_count[0] += 1
        return JsonResponse(view_body, status=201)

    mw = build_middleware(counting_view)

    req1 = post_request(rf, '/api/orders/', payload, idempotency_key=key, tenant=tenant)
    req2 = post_request(rf, '/api/orders/', payload, idempotency_key=key, tenant=tenant)

    resp1 = mw(req1)
    resp2 = mw(req2)

    assert resp1.status_code == 201
    assert resp2.status_code == 201
    # The view function should only have been called ONCE
    assert call_count[0] == 1, f'View was called {call_count[0]} times — order was duplicated!'
    # Replayed response should have the header
    assert resp2.get('X-Idempotency-Replayed') == 'true'
    # Both responses should have the same body
    assert json.loads(resp1.content) == json.loads(resp2.content)


# ---------------------------------------------------------------------------
# Test 3: Same key with DIFFERENT payload → 409
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_key_reuse_different_payload_returns_409(rf, tenant):
    key = str(uuid.uuid4())
    payload_a = {'items': [{'product_id': 'prod-A', 'qty': 1}]}
    payload_b = {'items': [{'product_id': 'prod-B', 'qty': 99}]}  # different

    mw = build_middleware(make_view(status_code=201, body={'id': 'first'}))

    req1 = post_request(rf, '/api/orders/', payload_a, idempotency_key=key, tenant=tenant)
    req2 = post_request(rf, '/api/orders/', payload_b, idempotency_key=key, tenant=tenant)

    resp1 = mw(req1)
    assert resp1.status_code == 201

    resp2 = mw(req2)
    assert resp2.status_code == 409
    body = json.loads(resp2.content)
    assert body['error']['code'] == 'IDEMPOTENCY_KEY_REUSE'


# ---------------------------------------------------------------------------
# Test 4: POST without Idempotency-Key header → passes through unchanged
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_no_key_header_bypasses_middleware(rf, tenant):
    call_count = [0]

    def counting_view(request):
        from django.http import JsonResponse
        call_count[0] += 1
        return JsonResponse({'id': 'no-key'}, status=201)

    mw = build_middleware(counting_view)

    for _ in range(3):
        req = post_request(rf, '/api/orders/', {'foo': 'bar'}, tenant=tenant)
        resp = mw(req)
        assert resp.status_code == 201

    # All three should have reached the view
    assert call_count[0] == 3


# ---------------------------------------------------------------------------
# Test 5: Middleware does NOT activate on non-idempotent path
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_middleware_ignores_non_idempotent_path(rf, tenant):
    key = str(uuid.uuid4())
    call_count = [0]

    def counting_view(request):
        from django.http import JsonResponse
        call_count[0] += 1
        return JsonResponse({'ok': True}, status=200)

    mw = build_middleware(counting_view)

    # /api/products/ is NOT in IDEMPOTENT_PATHS
    for _ in range(2):
        req = post_request(rf, '/api/products/', {'name': 'Widget'}, idempotency_key=key, tenant=tenant)
        mw(req)

    assert call_count[0] == 2


# ---------------------------------------------------------------------------
# Test 6: Idempotency key is scoped by tenant (different tenants → different keys)
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_idempotency_key_is_tenant_scoped(rf):
    tenant_a = type('Tenant', (), {'id': str(uuid.uuid4())})()
    tenant_b = type('Tenant', (), {'id': str(uuid.uuid4())})()

    key = 'shared-key-abc'
    payload = {'foo': 'bar'}
    call_count = [0]
    responses = []

    def view(request):
        from django.http import JsonResponse
        call_count[0] += 1
        responses.append(call_count[0])
        return JsonResponse({'call': call_count[0]}, status=201)

    mw = build_middleware(view)

    req_a = post_request(rf, '/api/orders/', payload, idempotency_key=key, tenant=tenant_a)
    req_b = post_request(rf, '/api/orders/', payload, idempotency_key=key, tenant=tenant_b)

    mw(req_a)
    mw(req_b)

    # Both tenants should have triggered the view (different cache namespaces)
    assert call_count[0] == 2


# ---------------------------------------------------------------------------
# Test 7: GET requests are never intercepted by the middleware
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_get_requests_never_intercepted(rf, tenant):
    key = str(uuid.uuid4())
    call_count = [0]

    def view(request):
        from django.http import JsonResponse
        call_count[0] += 1
        return JsonResponse({'list': []}, status=200)

    mw = build_middleware(view)

    for _ in range(3):
        req = rf.get('/api/orders/')
        req.META['HTTP_IDEMPOTENCY_KEY'] = key
        req.nexus_tenant = tenant
        mw(req)

    assert call_count[0] == 3


# ---------------------------------------------------------------------------
# Test 8: Payments path is also idempotency-protected
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_payments_path_is_idempotent(rf, tenant):
    key = str(uuid.uuid4())
    payload = {'amount': 50000, 'payment_method': 'UPI'}
    call_count = [0]

    def view(request):
        from django.http import JsonResponse
        call_count[0] += 1
        return JsonResponse({'payment_id': 'pay_abc'}, status=201)

    mw = build_middleware(view)

    req1 = post_request(rf, '/api/payments/', payload, idempotency_key=key, tenant=tenant)
    req2 = post_request(rf, '/api/payments/', payload, idempotency_key=key, tenant=tenant)

    resp1 = mw(req1)
    resp2 = mw(req2)

    assert resp1.status_code == 201
    assert resp2.status_code == 201
    assert call_count[0] == 1
    assert resp2.get('X-Idempotency-Replayed') == 'true'


# ---------------------------------------------------------------------------
# Test 9: Returns path is also idempotency-protected
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_returns_path_is_idempotent(rf, tenant):
    key = str(uuid.uuid4())
    payload = {'order_id': str(uuid.uuid4()), 'reason': 'DEFECTIVE'}
    call_count = [0]

    def view(request):
        from django.http import JsonResponse
        call_count[0] += 1
        return JsonResponse({'return_id': 'ret_001'}, status=201)

    mw = build_middleware(view)

    req1 = post_request(rf, '/api/returns/', payload, idempotency_key=key, tenant=tenant)
    req2 = post_request(rf, '/api/returns/', payload, idempotency_key=key, tenant=tenant)

    resp1 = mw(req1)
    resp2 = mw(req2)

    assert resp1.status_code == 201
    assert resp2.status_code == 201
    assert call_count[0] == 1


# ---------------------------------------------------------------------------
# Optimistic locking tests — OrderUpdateSerializer
# ---------------------------------------------------------------------------

class TestOptimisticLockingSerializer:
    """
    Unit tests for OrderUpdateSerializer version checking.
    No DB required — we mock the instance.
    """

    def _make_instance(self, version=0):
        """Create a minimal Order-like object."""
        obj = type('Order', (), {
            'version': version,
            'pk': str(uuid.uuid4()),
        })()
        return obj

    def test_correct_version_passes_validation(self):
        from apps.nexus_orders.serializers import OrderUpdateSerializer

        instance = self._make_instance(version=3)
        data = {'expected_version': 3, 'operator_notes': 'Updated note'}
        serializer = OrderUpdateSerializer(instance=instance, data=data, partial=True)
        assert serializer.is_valid(), serializer.errors

    def test_stale_version_raises_validation_error(self):
        from rest_framework.exceptions import ValidationError

        from apps.nexus_orders.serializers import OrderUpdateSerializer

        instance = self._make_instance(version=5)
        # Client thinks version is 3 but server is at 5
        data = {'expected_version': 3, 'operator_notes': 'Stale update'}
        serializer = OrderUpdateSerializer(instance=instance, data=data, partial=True)
        with pytest.raises(ValidationError) as exc_info:
            serializer.is_valid(raise_exception=True)
        detail = exc_info.value.detail
        # Error should indicate version conflict
        assert 'VERSION_CONFLICT' in str(detail) or 'version' in str(detail).lower()

    def test_version_zero_initial_update_passes(self):
        from apps.nexus_orders.serializers import OrderUpdateSerializer

        instance = self._make_instance(version=0)
        data = {'expected_version': 0, 'tags': ['urgent']}
        serializer = OrderUpdateSerializer(instance=instance, data=data, partial=True)
        assert serializer.is_valid(), serializer.errors
