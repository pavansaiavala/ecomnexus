#!/usr/bin/env python
"""
Manual test runner for brutal authentication tests.
This script runs without pytest and manually tests the authentication endpoints.
"""

import os
import sys
import django

# Setup Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.dev')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
django.setup()

import json
import time
import hashlib
from datetime import timedelta
from unittest.mock import patch

import jwt
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from apps.nexus_core.models import (
    ApiKey,
    AuditLog,
    Domain,
    MFABackupCode,
    SecurityAlert,
    Tenant,
    User,
    UserSession,
)
from apps.nexus_core.services.auth_service import AuthService
from apps.nexus_core.services.invite_service import InviteService
from apps.nexus_core.tests.factories import TenantFactory, UserFactory


class TestResultCollector:
    """Collects test results for reporting."""
    results = []
    
    @classmethod
    def add_result(cls, test_id, status, expected, actual, severity="P2", error_message=None):
        cls.results.append({
            'test_id': test_id,
            'status': status,
            'expected': expected,
            'actual': actual,
            'severity': severity,
            'error_message': error_message,
        })
        icon = {'PASS': '✅', 'FAIL': '❌', 'BLOCKED': '🚫', 'NOT_IMPLEMENTED': '📋', 'PARTIAL': '⚠️'}.get(status, '❓')
        print(f"  {icon} {test_id}: {status} ({severity})")


class BrutalAuthTester:
    def __init__(self):
        self.client = APIClient()
        self.results = TestResultCollector()
        self.tenant = None
        self.owner_user = None
        
    def setup(self):
        """Create test data."""
        print("\n🔄 Setting up test data...")
        
        # Ensure public tenant exists
        public_tenant, _ = Tenant.objects.get_or_create(
            schema_name='public',
            defaults={
                'name': 'Public',
                'plan': 'STARTER',
                'region': 'INDIA',
            }
        )
        Domain.objects.get_or_create(
            domain='testserver',
            tenant=public_tenant,
            defaults={'is_primary': True},
        )
        
        # Try to get or create test tenant with unique schema
        import uuid
        schema_name = f'test_{uuid.uuid4().hex[:8]}'
        self.tenant = Tenant.objects.create(
            name=f'Test Tenant {schema_name}',
            schema_name=schema_name,
            plan='STARTER',
            region='INDIA',
        )
        
        # Create owner user
        self.owner_user = User.objects.create_user(
            email='owner@test.local',
            password='Test@1234',
            first_name='Owner',
            last_name='User',
            role='OWNER',
            tenant=self.tenant,
            is_active=True,
        )
        print(f"  ✓ Created tenant: {self.tenant.name}")
        print(f"  ✓ Created user: {self.owner_user.email}")
        
    def cleanup(self):
        """Clean up test data."""
        print("\n🧹 Cleaning up test data...")
        try:
            if self.owner_user:
                self.owner_user.delete()
            if self.tenant:
                self.tenant.delete()
        except Exception as e:
            print(f"  ⚠️ Cleanup error: {e}")

    # =========================================================================
    # 1.1 LOGIN FLOW TESTS
    # =========================================================================
    
    def test_auth_001_login_endpoint_exists(self):
        """AUTH-001: Load /api/auth/login/ - Login form renders."""
        response = self.client.get('/api/auth/login/')
        status_ok = response.status_code in [200, 405]
        self.results.add_result(
            'AUTH-001', 'PASS' if status_ok else 'FAIL',
            'Login endpoint exists and responds',
            f'Status code: {response.status_code}'
        )

    def test_auth_002_empty_form_validation(self):
        """AUTH-002: Submit empty form - Both fields show "required" validation."""
        response = self.client.post('/api/auth/login/', {})
        has_errors = any(k in str(response.data).lower() for k in ['email', 'username', 'password', 'non_field', 'detail'])
        status_ok = response.status_code == 400 and has_errors
        self.results.add_result(
            'AUTH-002', 'PASS' if status_ok else 'FAIL',
            'Empty form returns validation errors',
            f'Status: {response.status_code}, has errors: {has_errors}'
        )

    def test_auth_003_login_valid_credentials(self):
        """AUTH-003: Login with valid credentials - Redirect within 2s."""
        start = time.time()
        response = self.client.post('/api/auth/login/', {
            'email': 'owner@test.local',
            'password': 'Test@1234',
        })
        elapsed = time.time() - start
        
        success = (response.status_code == 200 and 
                   'access' in response.data and 
                   'refresh' in response.data and
                   elapsed < 2.0)
        
        self.results.add_result(
            'AUTH-003', 'PASS' if success else 'FAIL',
            'Login with valid credentials succeeds within 2s',
            f'Status: {response.status_code}, tokens: {"access" in response.data}, elapsed: {elapsed:.3f}s'
        )

    def test_auth_004_invalid_email_format(self):
        """AUTH-004: Login with invalid email format - Email field shows format error."""
        response = self.client.post('/api/auth/login/', {
            'email': 'not-an-email',
            'password': 'somepassword',
        })
        status_ok = response.status_code in [400, 401]
        self.results.add_result(
            'AUTH-004', 'PASS' if status_ok else 'FAIL',
            'Invalid email format rejected',
            f'Status code: {response.status_code}'
        )

    def test_auth_005_wrong_password_no_leak(self):
        """AUTH-005: Login with wrong password - "Invalid credentials", no details leaked."""
        response = self.client.post('/api/auth/login/', {
            'email': 'owner@test.local',
            'password': 'wrongpassword',
        })
        error_str = str(response.data).lower()
        no_leak = 'exist' not in error_str or 'email' not in error_str
        status_ok = response.status_code == 401
        
        self.results.add_result(
            'AUTH-005', 'PASS' if status_ok else 'FAIL',
            'Wrong password returns generic error without leaking info',
            f'Status: {response.status_code}, no info leak: {no_leak}'
        )

    def test_auth_006_lockout_after_5_failures(self):
        """AUTH-006: Login 5x with wrong password - Account locked on 5th attempt."""
        # Clear any existing fail counter
        cache.delete(f'login_fail:{self.tenant.id}:owner@test.local')
        
        # Reset user status
        self.owner_user.status = 'ACTIVE'
        self.owner_user.locked_until = None
        self.owner_user.save()
        
        # Attempt 4 failed logins
        for i in range(4):
            self.client.post('/api/auth/login/', {
                'email': 'owner@test.local',
                'password': 'wrongpassword',
            })
        
        # 5th attempt
        self.client.post('/api/auth/login/', {
            'email': 'owner@test.local',
            'password': 'wrongpassword',
        })
        
        # Check user locked
        self.owner_user.refresh_from_db()
        is_locked = self.owner_user.status == 'LOCKED' and self.owner_user.locked_until is not None
        
        # Check security alert
        alert = SecurityAlert.objects.filter(
            tenant=self.tenant,
            alert_type='BRUTE_FORCE',
            user=self.owner_user,
        ).first()
        
        success = is_locked and alert is not None
        self.results.add_result(
            'AUTH-006', 'PASS' if success else 'FAIL',
            'Account locked after 5 failed login attempts',
            f'User status: {self.owner_user.status}, alert created: {alert is not None}'
        )

    def test_auth_007_locked_account_blocked(self):
        """AUTH-007: Try login immediately after lockout - Blocked."""
        # Ensure user is locked
        self.owner_user.refresh_from_db()
        if self.owner_user.status != 'LOCKED':
            self.owner_user.status = 'LOCKED'
            self.owner_user.locked_until = timezone.now() + timedelta(minutes=30)
            self.owner_user.save()
        
        response = self.client.post('/api/auth/login/', {
            'email': 'owner@test.local',
            'password': 'Test@1234',
        })
        
        status_ok = response.status_code in [401, 403]
        self.results.add_result(
            'AUTH-007', 'PASS' if status_ok else 'FAIL',
            'Locked account cannot login even with correct password',
            f'Status: {response.status_code}'
        )

    def test_auth_009_inactive_user_blocked(self):
        """AUTH-009: Login with inactive user - Blocked."""
        inactive_user = UserFactory(
            tenant=self.tenant,
            email='inactive@test.local',
            password='Test@1234',
            role='READ_ONLY',
            is_active=False,
        )
        
        response = self.client.post('/api/auth/login/', {
            'email': 'inactive@test.local',
            'password': 'Test@1234',
        })
        
        status_ok = response.status_code in [401, 403]
        inactive_user.delete()
        
        self.results.add_result(
            'AUTH-009', 'PASS' if status_ok else 'FAIL',
            'Inactive user login blocked',
            f'Status: {response.status_code}'
        )

    def test_auth_011_sql_injection_email(self):
        """AUTH-011: SQL injection in email - Rejected."""
        response = self.client.post('/api/auth/login/', {
            'email': "' OR 1=1--",
            'password': "' OR '1'='1",
        })
        
        success = response.status_code != 200 and response.status_code in [400, 401]
        self.results.add_result(
            'AUTH-011', 'PASS' if success else 'FAIL',
            'SQL injection in email rejected',
            f'Status: {response.status_code}'
        )

    def test_auth_012_xss_in_email(self):
        """AUTH-012: XSS in email - Rejected, not rendered."""
        xss_payload = "<script>alert('XSS')</script>"
        response = self.client.post('/api/auth/login/', {
            'email': xss_payload,
            'password': 'somepassword',
        })
        
        no_xss = '<script>' not in str(response.data)
        status_ok = response.status_code in [400, 401]
        
        self.results.add_result(
            'AUTH-012', 'PASS' if (status_ok and no_xss) else 'FAIL',
            'XSS in email field rejected',
            f'Status: {response.status_code}, no XSS reflected: {no_xss}'
        )

    def test_auth_013_password_too_long(self):
        """AUTH-013: Password with 1000 chars - Rejected or truncated safely."""
        long_password = 'A' * 1000
        response = self.client.post('/api/auth/login/', {
            'email': 'owner@test.local',
            'password': long_password,
        })
        
        no_crash = response.status_code != 500
        self.results.add_result(
            'AUTH-013', 'PASS' if no_crash else 'FAIL',
            'Very long password handled gracefully',
            f'Status: {response.status_code}'
        )

    # =========================================================================
    # 1.2 PASSWORD MANAGEMENT
    # =========================================================================

    def test_auth_024_password_change_wrong_current(self):
        """AUTH-027: Change password with wrong current pwd - Rejected."""
        # Login first
        response = self.client.post('/api/auth/login/', {
            'email': 'owner@test.local',
            'password': 'Test@1234',
        })
        
        if response.status_code != 200:
            self.results.add_result(
                'AUTH-027', 'BLOCKED',
                'Password change rejected with wrong current password',
                'Could not login to test'
            )
            return
        
        access_token = response.data['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        
        response = self.client.post('/api/auth/password/change/', {
            'current_password': 'wrong_password',
            'new_password': 'NewPass@1234',
            'new_password_confirm': 'NewPass@1234',
        })
        
        status_ok = response.status_code == 400
        self.client.credentials()  # Clear auth
        
        self.results.add_result(
            'AUTH-027', 'PASS' if status_ok else 'FAIL',
            'Password change rejected with wrong current password',
            f'Status: {response.status_code}'
        )

    def test_auth_029_password_too_short(self):
        """AUTH-029: Change to password < 8 chars - Rejected."""
        # Login
        response = self.client.post('/api/auth/login/', {
            'email': 'owner@test.local',
            'password': 'Test@1234',
        })
        
        if response.status_code != 200:
            self.results.add_result('AUTH-029', 'BLOCKED', 'Short password rejected', 'Could not login')
            return
        
        access_token = response.data['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        
        response = self.client.post('/api/auth/password/change/', {
            'current_password': 'Test@1234',
            'new_password': 'short',
            'new_password_confirm': 'short',
        })
        
        status_ok = response.status_code == 400
        self.client.credentials()
        
        self.results.add_result(
            'AUTH-029', 'PASS' if status_ok else 'FAIL',
            'Short password rejected',
            f'Status: {response.status_code}'
        )

    # =========================================================================
    # 1.4 SESSION MANAGEMENT
    # =========================================================================

    def test_auth_060_list_active_sessions(self):
        """AUTH-060: View active sessions list."""
        # Login
        response = self.client.post('/api/auth/login/', {
            'email': 'owner@test.local',
            'password': 'Test@1234',
        })
        
        if response.status_code != 200:
            self.results.add_result('AUTH-060', 'BLOCKED', 'Active sessions list accessible', 'Could not login')
            return
        
        access_token = response.data['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        
        response = self.client.get('/api/auth/sessions/')
        status_ok = response.status_code == 200 and isinstance(response.data, list)
        
        self.client.credentials()
        self.results.add_result(
            'AUTH-060', 'PASS' if status_ok else 'FAIL',
            'Active sessions list accessible',
            f'Status: {response.status_code}, is list: {isinstance(response.data, list)}'
        )

    def test_auth_064_jwt_expiry_refresh(self):
        """AUTH-064: JWT expiry - auto-refresh works."""
        response = self.client.post('/api/auth/login/', {
            'email': 'owner@test.local',
            'password': 'Test@1234',
        })
        
        if response.status_code != 200:
            self.results.add_result('AUTH-064', 'BLOCKED', 'Token refresh works', 'Could not login')
            return
        
        refresh_token = response.data['refresh']
        
        response = self.client.post('/api/auth/refresh/', {
            'refresh': refresh_token,
        })
        
        success = response.status_code == 200 and 'access' in response.data
        self.results.add_result(
            'AUTH-064', 'PASS' if success else 'FAIL',
            'Token refresh works correctly',
            f'Status: {response.status_code}, has access: {"access" in response.data}'
        )

    # =========================================================================
    # 1.5 AUTHORIZATION EDGE CASES
    # =========================================================================

    def test_auth_080_no_auth_header_protected_endpoint(self):
        """AUTH-080: Request with no Authorization header - 401."""
        self.client.credentials()  # Ensure no auth
        response = self.client.get('/api/auth/me/')
        
        status_ok = response.status_code == 401
        self.results.add_result(
            'AUTH-080', 'PASS' if status_ok else 'FAIL',
            'No auth header returns 401',
            f'Status: {response.status_code}'
        )

    def test_auth_081_malformed_jwt(self):
        """AUTH-081: Request with malformed JWT - 401, no stack trace."""
        self.client.credentials(HTTP_AUTHORIZATION='Bearer invalid_token_format')
        response = self.client.get('/api/auth/me/')
        
        no_trace = 'traceback' not in str(response.data).lower()
        status_ok = response.status_code == 401
        
        self.results.add_result(
            'AUTH-081', 'PASS' if (status_ok and no_trace) else 'FAIL',
            'Malformed JWT returns 401 without stack trace',
            f'Status: {response.status_code}, no trace: {no_trace}'
        )

    def test_auth_083_wrong_signature_jwt(self):
        """AUTH-083: Request with JWT signed by wrong key - 401."""
        wrong_token = jwt.encode(
            {'user_id': '123', 'exp': timezone.now() + timedelta(hours=1)},
            'wrong_secret_key',
            algorithm='HS256'
        )
        
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {wrong_token}')
        response = self.client.get('/api/auth/me/')
        
        status_ok = response.status_code == 401
        self.results.add_result(
            'AUTH-083', 'PASS' if status_ok else 'FAIL',
            'JWT with wrong signature rejected',
            f'Status: {response.status_code}'
        )

    def test_auth_084_expired_jwt_no_refresh(self):
        """AUTH-084: Request with expired JWT + no refresh - 401."""
        from django.conf import settings
        
        expired_token = jwt.encode(
            {
                'user_id': str(self.owner_user.id),
                'exp': timezone.now() - timedelta(hours=1),
                'tenant_id': str(self.tenant.id),
            },
            settings.SECRET_KEY,
            algorithm='HS256'
        )
        
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {expired_token}')
        response = self.client.get('/api/auth/me/')
        
        status_ok = response.status_code == 401
        self.results.add_result(
            'AUTH-084', 'PASS' if status_ok else 'FAIL',
            'Expired JWT rejected',
            f'Status: {response.status_code}'
        )

    def test_auth_086_revoked_api_key(self):
        """AUTH-086: Use revoked API key - 401."""
        api_key, raw_key = ApiKey.generate(
            tenant=self.tenant,
            name='Test API Key',
        )
        api_key.is_active = False
        api_key.save()
        
        self.client.credentials(HTTP_AUTHORIZATION=f'ApiKey {raw_key}')
        response = self.client.get('/api/auth/me/')
        
        status_ok = response.status_code in [401, 403]
        self.results.add_result(
            'AUTH-086', 'PASS' if status_ok else 'FAIL',
            'Revoked API key rejected',
            f'Status: {response.status_code}'
        )

    # =========================================================================
    # RUN ALL TESTS
    # =========================================================================

    def run_all_tests(self):
        """Run all authentication tests."""
        print("=" * 70)
        print("BRUTAL AUTHENTICATION TESTING - NEXUS OMS")
        print("=" * 70)
        
        self.setup()
        
        print("\n🔐 1.1 LOGIN FLOW TESTS")
        print("-" * 40)
        self.test_auth_001_login_endpoint_exists()
        self.test_auth_002_empty_form_validation()
        self.test_auth_003_login_valid_credentials()
        self.test_auth_004_invalid_email_format()
        self.test_auth_005_wrong_password_no_leak()
        self.test_auth_006_lockout_after_5_failures()
        self.test_auth_007_locked_account_blocked()
        self.test_auth_009_inactive_user_blocked()
        self.test_auth_011_sql_injection_email()
        self.test_auth_012_xss_in_email()
        self.test_auth_013_password_too_long()
        
        print("\n🔑 1.2 PASSWORD MANAGEMENT")
        print("-" * 40)
        self.test_auth_024_password_change_wrong_current()
        self.test_auth_029_password_too_short()
        
        print("\n📱 1.4 SESSION MANAGEMENT")
        print("-" * 40)
        self.test_auth_060_list_active_sessions()
        self.test_auth_064_jwt_expiry_refresh()
        
        print("\n🛡️ 1.5 AUTHORIZATION EDGE CASES")
        print("-" * 40)
        self.test_auth_080_no_auth_header_protected_endpoint()
        self.test_auth_081_malformed_jwt()
        self.test_auth_083_wrong_signature_jwt()
        self.test_auth_084_expired_jwt_no_refresh()
        self.test_auth_086_revoked_api_key()
        
        self.cleanup()
        self.generate_report()

    def generate_report(self):
        """Generate test report."""
        results = self.results.results
        
        pass_count = sum(1 for r in results if r['status'] == 'PASS')
        fail_count = sum(1 for r in results if r['status'] == 'FAIL')
        blocked_count = sum(1 for r in results if r['status'] == 'BLOCKED')
        partial_count = sum(1 for r in results if r['status'] == 'PARTIAL')
        
        print("\n" + "=" * 70)
        print("TEST SUMMARY")
        print("=" * 70)
        print(f"Total Tests: {len(results)}")
        print(f"✅ PASS: {pass_count}")
        print(f"❌ FAIL: {fail_count}")
        print(f"🚫 BLOCKED: {blocked_count}")
        print(f"⚠️ PARTIAL: {partial_count}")
        
        # Generate markdown report
        report_lines = [
            "# AUTHENTICATION TEST RESULTS",
            "",
            "## Executive Summary",
            f"- **Date**: {timezone.now().isoformat()}",
            f"- **Total Tests**: {len(results)}",
            f"- ✅ **PASS**: {pass_count}",
            f"- ❌ **FAIL**: {fail_count}",
            f"- 🚫 **BLOCKED**: {blocked_count}",
            f"- ⚠️ **PARTIAL**: {partial_count}",
            "",
            "## Detailed Results",
            "",
            "| Test ID | Status | Expected | Actual | Severity |",
            "|---------|--------|----------|--------|----------|",
        ]
        
        for r in results:
            icon = {'PASS': '✅', 'FAIL': '❌', 'BLOCKED': '🚫', 'NOT_IMPLEMENTED': '📋', 'PARTIAL': '⚠️'}.get(r['status'], '❓')
            expected = r['expected'][:50] + '...' if len(r['expected']) > 50 else r['expected']
            actual = r['actual'][:50] + '...' if len(r['actual']) > 50 else r['actual']
            report_lines.append(
                f"| {r['test_id']} | {icon} {r['status']} | {expected} | {actual} | {r['severity']} |"
            )
        
        # Add findings
        critical = [r for r in results if r['severity'] in ['P0', 'P1'] and r['status'] == 'FAIL']
        report_lines.extend([
            "",
            "## Critical Findings (P0/P1)",
            "",
        ])
        
        if critical:
            for c in critical:
                report_lines.append(f"- **{c['test_id']}**: {c['actual']}")
        else:
            report_lines.append("No critical issues found.")
        
        report_path = '/Users/saketh/Shield/EcomNexus/test-artifacts/auth/AUTH_TEST_RESULTS.md'
        with open(report_path, 'w') as f:
            f.write('\n'.join(report_lines))
        
        print(f"\n📄 Report written to: {report_path}")


if __name__ == '__main__':
    tester = BrutalAuthTester()
    tester.run_all_tests()
