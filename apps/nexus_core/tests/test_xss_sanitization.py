"""
Tests for XSS sanitization layer.

Closes: SEC-003 (stored XSS), PRODUCT-007 (script in product name),
        PRODUCT-012 (malicious SVG)

Run with:
    pytest apps/nexus_core/tests/test_xss_sanitization.py -v
"""
import io

import pytest

from apps.nexus_core.utils.sanitizer import sanitize_plain, sanitize_rich


# ---------------------------------------------------------------------------
# Unit tests: sanitize_plain
# ---------------------------------------------------------------------------

class TestSanitizePlain:
    """sanitize_plain() strips ALL HTML tags — only safe text must remain."""

    def test_strips_script_tag(self):
        dirty = '<script>alert(1)</script>My Product'
        result = sanitize_plain(dirty)
        assert '<script' not in result
        assert 'alert(1)' in result  # text content preserved
        assert 'My Product' in result

    def test_strips_img_onerror(self):
        dirty = '<img src=x onerror=alert(1)>Description'
        result = sanitize_plain(dirty)
        assert '<img' not in result
        assert 'onerror' not in result
        assert 'Description' in result

    def test_strips_all_html(self):
        dirty = '<strong>Bold text</strong>'
        result = sanitize_plain(dirty)
        assert '<strong>' not in result
        assert 'Bold text' in result

    def test_strips_anchor_with_javascript_href(self):
        dirty = '<a href="javascript:void(0)">click me</a>'
        result = sanitize_plain(dirty)
        assert '<a' not in result
        assert 'javascript' not in result
        assert 'click me' in result

    def test_empty_string_returns_empty(self):
        assert sanitize_plain('') == ''

    def test_none_returns_none(self):
        assert sanitize_plain(None) is None

    def test_plain_text_unchanged(self):
        clean = 'My Great Product Name'
        assert sanitize_plain(clean) == clean

    def test_strips_nested_script(self):
        dirty = '<div><script>evil()</script></div>'
        result = sanitize_plain(dirty)
        assert '<script' not in result
        assert '<div>' not in result

    def test_strips_html_comment(self):
        dirty = '<!-- <script>alert(1)</script> -->safe text'
        result = sanitize_plain(dirty)
        assert '<script' not in result
        assert 'safe text' in result


# ---------------------------------------------------------------------------
# Unit tests: sanitize_rich
# ---------------------------------------------------------------------------

class TestSanitizeRich:
    """sanitize_rich() keeps safe tags but strips script/onerror."""

    def test_preserves_strong_tag(self):
        value = '<strong>Bold text</strong>'
        result = sanitize_rich(value)
        assert '<strong>Bold text</strong>' in result

    def test_strips_script_from_rich(self):
        dirty = '<p>Hello</p><script>alert(1)</script>'
        result = sanitize_rich(dirty)
        assert '<script' not in result
        assert '<p>Hello</p>' in result

    def test_strips_onerror_from_img(self):
        dirty = '<img src="product.jpg" onerror="alert(1)" alt="test">'
        result = sanitize_rich(dirty)
        assert 'onerror' not in result
        # src and alt are allowed
        assert 'src="product.jpg"' in result
        assert 'alt="test"' in result

    def test_strips_javascript_href(self):
        dirty = '<a href="javascript:alert(1)">Link</a>'
        result = sanitize_rich(dirty)
        # bleach strips disallowed protocol hrefs
        assert 'javascript:' not in result

    def test_preserves_allowed_tags(self):
        value = '<p>Para</p><ol><li>item 1</li></ol><h2>Title</h2>'
        result = sanitize_rich(value)
        assert '<p>' in result
        assert '<ol>' in result
        assert '<li>' in result
        assert '<h2>' in result

    def test_strips_html_comment(self):
        dirty = '<!-- comment --><p>text</p>'
        result = sanitize_rich(dirty)
        assert '<!--' not in result
        assert '<p>text</p>' in result

    def test_strips_iframe(self):
        dirty = '<p>text</p><iframe src="http://evil.com"></iframe>'
        result = sanitize_rich(dirty)
        assert '<iframe' not in result
        assert '<p>text</p>' in result

    def test_strips_style_attribute_with_expression(self):
        dirty = '<p style="background:url(javascript:alert(1))">text</p>'
        result = sanitize_rich(dirty)
        assert 'javascript:' not in result

    def test_empty_value(self):
        assert sanitize_rich('') == ''

    def test_none_value(self):
        assert sanitize_rich(None) is None


# ---------------------------------------------------------------------------
# Integration-style tests: Serializer validation
# ---------------------------------------------------------------------------

@pytest.mark.django_db
class TestProductSerializerXSS:
    """Verify XSS sanitization is applied in ProductSerializer."""

    def test_product_name_script_stripped(self):
        from apps.nexus_products.serializers import ProductSerializer
        serializer = ProductSerializer(data={
            'name': '<script>alert(1)</script>Shirt',
            'sku': 'SHIRT-001',
            'description': 'Normal desc',
            'status': 'ACTIVE',
        })
        # run field validation
        serializer.is_valid()
        validated_name = serializer.validated_data.get('name', '')
        assert '<script' not in validated_name
        assert 'Shirt' in validated_name

    def test_product_description_onerror_stripped(self):
        from apps.nexus_products.serializers import ProductSerializer
        serializer = ProductSerializer(data={
            'name': 'Normal Name',
            'sku': 'SHIRT-002',
            'description': '<img src=x onerror=alert(1)><p>Nice product</p>',
            'status': 'ACTIVE',
        })
        serializer.is_valid()
        validated_desc = serializer.validated_data.get('description', '')
        assert 'onerror' not in validated_desc
        assert '<p>Nice product</p>' in validated_desc

    def test_legitimate_rich_text_preserved_in_description(self):
        from apps.nexus_products.serializers import ProductSerializer
        serializer = ProductSerializer(data={
            'name': 'Bold Name',
            'sku': 'SHIRT-003',
            'description': '<strong>Bold text</strong><p>Paragraph</p>',
            'status': 'ACTIVE',
        })
        serializer.is_valid()
        validated_desc = serializer.validated_data.get('description', '')
        assert '<strong>Bold text</strong>' in validated_desc
        assert '<p>Paragraph</p>' in validated_desc


@pytest.mark.django_db
class TestCustomerSerializerXSS:
    """Verify XSS sanitization is applied in CustomerSerializer."""

    def test_customer_name_script_stripped(self):
        from apps.nexus_customers.serializers import CustomerSerializer
        serializer = CustomerSerializer(data={
            'name': '<script>alert(1)</script>John Doe',
            'phone': '9999999999',
            'email': 'john@example.com',
        })
        serializer.is_valid()
        validated_name = serializer.validated_data.get('name', '')
        assert '<script' not in validated_name
        assert 'John Doe' in validated_name


@pytest.mark.django_db
class TestOrderNoteSerializerXSS:
    """Verify XSS sanitization is applied in OrderNoteSerializer."""

    def test_order_note_script_stripped(self):
        from apps.nexus_orders.serializers import OrderNoteSerializer
        serializer = OrderNoteSerializer(data={
            'note': '<script>alert(1)</script>Please handle carefully',
            'is_pinned': False,
        })
        serializer.is_valid()
        validated_note = serializer.validated_data.get('note', '')
        assert '<script' not in validated_note
        assert 'Please handle carefully' in validated_note


@pytest.mark.django_db
class TestVendorSerializerXSS:
    """Verify XSS sanitization is applied in VendorDetailSerializer."""

    def test_vendor_name_script_stripped(self):
        from apps.nexus_vendors.serializers import VendorDetailSerializer
        serializer = VendorDetailSerializer(data={
            'name': '<script>alert(1)</script>ACME Corp',
            'code': 'ACME',
            'payment_terms': 'NET30',
        })
        serializer.is_valid()
        validated_name = serializer.validated_data.get('name', '')
        assert '<script' not in validated_name
        assert 'ACME Corp' in validated_name


# ---------------------------------------------------------------------------
# File upload validation tests
# ---------------------------------------------------------------------------

class TestFileValidation:
    """Tests for magic-bytes file upload validation."""

    def _make_file(self, content: bytes, name: str):
        f = io.BytesIO(content)
        f.name = name
        f.size = len(content)
        f.seek = lambda *a: io.BytesIO.seek(f, *a)
        return f

    def test_valid_jpeg_accepted(self):
        from apps.nexus_core.utils.file_validators import validate_image_upload
        from django.core.exceptions import ValidationError
        jpeg_header = b'\xff\xd8\xff\xe0' + b'\x00' * 100
        f = self._make_file(jpeg_header, 'photo.jpg')
        # Should not raise
        try:
            validate_image_upload(f)
        except ValidationError:
            pytest.fail("Valid JPEG should be accepted")

    def test_svg_rejected_by_extension(self):
        from apps.nexus_core.utils.file_validators import validate_image_upload
        from django.core.exceptions import ValidationError
        svg_content = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
        f = self._make_file(svg_content, 'evil.svg')
        with pytest.raises(ValidationError, match="SVG files are not allowed"):
            validate_image_upload(f)

    def test_exe_rejected(self):
        from apps.nexus_core.utils.file_validators import validate_image_upload
        from django.core.exceptions import ValidationError
        # MZ header = Windows PE/EXE
        exe_header = b'MZ\x90\x00' + b'\x00' * 100
        f = self._make_file(exe_header, 'malware.exe')
        with pytest.raises(ValidationError):
            validate_image_upload(f)

    def test_html_disguised_as_jpg_rejected(self):
        from apps.nexus_core.utils.file_validators import validate_image_upload
        from django.core.exceptions import ValidationError
        html_content = b'<html><body><script>evil()</script></body></html>'
        f = self._make_file(html_content, 'notanimage.jpg')
        with pytest.raises(ValidationError):
            validate_image_upload(f)

    def test_file_too_large_rejected(self):
        from apps.nexus_core.utils.file_validators import validate_image_upload, IMAGE_MAX_BYTES
        from django.core.exceptions import ValidationError
        # Fake a file that reports size > 10MB
        f = io.BytesIO(b'\xff\xd8\xff\xe0' + b'\x00' * 100)
        f.name = 'big_photo.jpg'
        f.size = IMAGE_MAX_BYTES + 1
        with pytest.raises(ValidationError, match="too large"):
            validate_image_upload(f)

    def test_valid_png_accepted(self):
        from apps.nexus_core.utils.file_validators import validate_image_upload
        from django.core.exceptions import ValidationError
        png_header = b'\x89PNG\r\n\x1a\n' + b'\x00' * 100
        f = self._make_file(png_header, 'image.png')
        try:
            validate_image_upload(f)
        except ValidationError:
            pytest.fail("Valid PNG should be accepted")


# ---------------------------------------------------------------------------
# XSS query string middleware tests
# ---------------------------------------------------------------------------

class TestXSSQueryStringMiddleware:
    """Tests for XSSQueryStringMiddleware."""

    def _get_middleware(self):
        from apps.nexus_core.middleware import XSSQueryStringMiddleware
        responses = []

        def dummy_get_response(request):
            from django.http import HttpResponse
            responses.append('called')
            return HttpResponse('ok', status=200)

        mw = XSSQueryStringMiddleware(dummy_get_response)
        return mw, responses

    def _make_request(self, query_string: str):
        from django.test import RequestFactory
        factory = RequestFactory()
        request = factory.get('/', QUERY_STRING=query_string)
        request.nexus_tenant = None
        return request

    def test_clean_query_passes_through(self):
        mw, responses = self._get_middleware()
        request = self._make_request('page=1&q=shoes')
        response = mw(request)
        assert response.status_code == 200
        assert 'called' in responses

    def test_script_tag_in_query_rejected(self):
        mw, _ = self._get_middleware()
        request = self._make_request('q=<script>alert(1)</script>')
        response = mw(request)
        assert response.status_code == 400

    def test_javascript_colon_in_query_rejected(self):
        mw, _ = self._get_middleware()
        request = self._make_request('redirect=javascript:alert(1)')
        response = mw(request)
        assert response.status_code == 400

    def test_onerror_in_query_rejected(self):
        mw, _ = self._get_middleware()
        request = self._make_request('data=<img onerror=alert(1)>')
        response = mw(request)
        assert response.status_code == 400

    def test_url_encoded_script_tag_rejected(self):
        mw, _ = self._get_middleware()
        # percent-encoded <script>
        request = self._make_request('q=%3Cscript%3Ealert%281%29%3C%2Fscript%3E')
        response = mw(request)
        assert response.status_code == 400

    def test_empty_query_string_passes(self):
        mw, responses = self._get_middleware()
        request = self._make_request('')
        response = mw(request)
        assert response.status_code == 200
        assert 'called' in responses


# ---------------------------------------------------------------------------
# Response does not contain <script test
# ---------------------------------------------------------------------------

@pytest.mark.django_db
class TestProductResponseNoScript:
    """Verify that stored products do not expose raw script tags in API response."""

    def test_stored_product_response_no_script(self, db):
        """
        Simulate storing a product with XSS payload and verifying the
        serializer output doesn't contain raw <script tags.
        """
        from apps.nexus_products.serializers import ProductSerializer
        # Simulate what would be serialized back after saving
        dirty_name = '<script>alert(1)</script>T-Shirt'
        serializer = ProductSerializer(data={
            'name': dirty_name,
            'sku': 'TSHIRT-XSS',
            'description': '<p>Normal</p><script>xss()</script>',
            'status': 'ACTIVE',
        })
        serializer.is_valid()
        # After sanitization the data going into the DB should be clean
        assert '<script' not in serializer.validated_data.get('name', '')
        assert '<script' not in serializer.validated_data.get('description', '')
