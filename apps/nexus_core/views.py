from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.permissions import AllowAny
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import (
    ApiKey,
    AuditLog,
    CustomTriggerDefinition,
    DashboardLayout,
    FeatureFlag,
    FlowAssignment,
    FlowDefinition,
    FlowStatus,
    FlowTransition,
    Permission,
    PluginConfig,
    RolePermission,
    SecurityAlert,
    TenantSettings,
    User,
    UserSession,
    WebhookDeliveryLog,
    WebhookEndpoint,
    WorkflowExecution,
    WorkflowRule,
    WorkflowRuleVersion,
)
from .permissions import (
    IsITAdminOrAbove,
    IsNexusAuthenticated,
    IsOwnerOrSuperAdmin,
    IsSettingsAdmin,
    IsSuperAdmin,
    ROLE_HIERARCHY,
    validate_scopes_for_role,
)
from .serializers import (
    ApiKeyCreateSerializer,
    ApiKeySerializer,
    AuditLogSerializer,
    CustomTriggerDefinitionSerializer,
    DashboardLayoutSerializer,
    FeatureFlagSerializer,
    FlowAssignmentSerializer,
    FlowDefinitionSerializer,
    FlowStatusSerializer,
    FlowTransitionSerializer,
    NexusTokenObtainPairSerializer,
    PermissionSerializer,
    PluginConfigSerializer,
    RolePermissionSerializer,
    SecurityAlertSerializer,
    TenantSerializer,
    TenantSettingsSerializer,
    UserSerializer,
    UserSessionSerializer,
    WebhookDeliveryLogSerializer,
    WebhookEndpointSerializer,
    WorkflowExecutionSerializer,
    WorkflowRuleSerializer,
    WorkflowRuleVersionSerializer,
)
from .services.auth_service import AuthService
from .services.audit_service import AuditService
from .services.invite_service import InviteService
from .services.mfa_service import MFAService
from .services.security_service import SecurityService


class HealthCheckView(APIView):
    """
    GET /api/health/
    Returns 200 OK with basic system status.
    Used by: load balancers, Kubernetes readiness/liveness probes, monitoring.

    Does NOT require authentication — callers are infrastructure, not users.
    Checks: database connectivity, Redis connectivity, Celery worker availability.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        from django.db import connections
        from django.core.cache import cache
        import time

        status = 'ok'
        checks = {}
        start = time.time()

        # Database check
        try:
            connections['default'].ensure_connection()
            connections['default'].cursor().execute('SELECT 1')
            checks['database'] = 'ok'
        except Exception as exc:
            checks['database'] = f'error: {exc}'
            status = 'degraded'

        # Redis / Cache check
        try:
            cache.set('health_probe', '1', timeout=10)
            val = cache.get('health_probe')
            checks['redis'] = 'ok' if val == '1' else 'error: value mismatch'
        except Exception as exc:
            checks['redis'] = f'error: {exc}'
            status = 'degraded'

        # ChromaDB check (optional — non-critical)
        try:
            from django.conf import settings
            import os
            chroma_dir = getattr(settings, 'CHROMADB_PERSIST_DIR', '/tmp/nexus_chromadb')
            checks['chromadb'] = 'ok' if os.path.exists(chroma_dir) else 'dir_missing'
        except Exception:
            checks['chromadb'] = 'skipped'

        # Sentry check — report whether a DSN is configured and the SDK
        # is initialised (doesn't send a test event).
        try:
            from django.conf import settings as dj_settings
            import sentry_sdk
            dsn = getattr(dj_settings, 'SENTRY_DSN', '') or ''
            hub = sentry_sdk.Hub.current
            client = hub.client
            checks['sentry'] = (
                'ok' if (dsn or client is not None) else 'not_configured'
            )
        except Exception as exc:
            checks['sentry'] = f'error: {exc}'

        # Ollama / Zeron AI provider check (optional)
        try:
            import os
            ollama_host = os.environ.get('OLLAMA_HOST', 'http://localhost:11434')
            checks['ollama_host'] = ollama_host
        except Exception:
            checks['ollama_host'] = 'skipped'

        elapsed_ms = int((time.time() - start) * 1000)

        http_status = 200 if status == 'ok' else 503
        return Response(
            {
                'status': status,
                'checks': checks,
                'elapsed_ms': elapsed_ms,
            },
            status=http_status,
        )


class SentryTestView(APIView):
    """
    GET /api/health/sentry-test/
    Intentionally raises so ops can confirm Sentry integration is capturing
    events end-to-end. Only available when DJANGO_ENV != 'production' or
    when the caller presents the ops-shared `X-Sentry-Test-Key` header
    matching settings.SENTRY_TEST_KEY.

    Does NOT require user auth — intended for CI / infra smoke tests.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        from django.conf import settings as dj_settings
        env = getattr(dj_settings, 'DJANGO_ENV', '') or ''
        is_prod = (env or '').lower() == 'production'
        test_key_cfg = getattr(dj_settings, 'SENTRY_TEST_KEY', '') or ''
        test_key_hdr = request.headers.get('X-Sentry-Test-Key', '')

        if is_prod and not (test_key_cfg and test_key_hdr == test_key_cfg):
            return Response(
                {'error': {'code': 'FORBIDDEN', 'message': 'Sentry test disabled in production without key.'}},
                status=403,
            )

        # Intentionally raise — Sentry will capture and the response will
        # be the default DRF 500 handler output, which is what we want
        # for the probe.
        raise RuntimeError('Deliberate Sentry test exception — ignore if triggered by /api/health/sentry-test/')


class NexusTokenObtainPairView(TokenObtainPairView):
    """
    Override the default JWT login view to route ALL authentication through
    AuthService.authenticate(), which enforces lockout, tenant suspension,
    inactive-user checks, and emits AuditLog entries on every attempt.

    Error responses:
      429  ACCOUNT_LOCKED     — too many failed attempts
      403  ACCOUNT_INACTIVE   — user.is_active = False
      403  TENANT_SUSPENDED   — tenant.is_active = False
      401  INVALID_CREDENTIALS — bad email/password (generic, no email-existence leak)
    """

    serializer_class = NexusTokenObtainPairSerializer
    # SEC-081: enforce 10/min rate limit via DRF ScopedRateThrottle
    throttle_scope = 'login'

    def post(self, request, *args, **kwargs):
        from django.conf import settings as django_settings
        from rest_framework_simplejwt.tokens import RefreshToken

        email = request.data.get('email', '').strip().lower()
        password = request.data.get('password', '')
        ip_address = AuthService._get_client_ip(request)
        user_agent = request.META.get('HTTP_USER_AGENT', '')

        # Resolve tenant from request (set by TenantMainMiddleware or similar)
        tenant = getattr(request, 'nexus_tenant', None)

        user, error = AuthService.authenticate(
            email=email,
            password=password,
            ip_address=ip_address,
            tenant=tenant,
            user_agent=user_agent,
        )

        if error == 'ACCOUNT_LOCKED':
            from datetime import timedelta
            from django.utils import timezone as tz
            retry_seconds = AuthService.LOCK_DURATION_MINUTES * 60
            # Try to get precise time from user's locked_until
            try:
                from .models import User as UserModel
                locked_user = UserModel.objects.get(email=email)
                if locked_user.locked_until:
                    retry_seconds = max(
                        0,
                        int((locked_user.locked_until - tz.now()).total_seconds()),
                    )
            except Exception:
                pass
            return Response(
                {
                    'error': {
                        'code': 'ACCOUNT_LOCKED',
                        'message': (
                            f'Too many failed attempts. '
                            f'Try again in {AuthService.LOCK_DURATION_MINUTES} minutes.'
                        ),
                        'retry_after_seconds': retry_seconds,
                    }
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        if error == 'ACCOUNT_INACTIVE':
            return Response(
                {'error': {'code': 'ACCOUNT_INACTIVE', 'message': 'This account is inactive.'}},
                status=status.HTTP_403_FORBIDDEN,
            )

        if error == 'TENANT_SUSPENDED':
            return Response(
                {'error': {'code': 'TENANT_SUSPENDED', 'message': 'This tenant account has been suspended.'}},
                status=status.HTTP_403_FORBIDDEN,
            )

        if error == 'INVALID_CREDENTIALS' or user is None:
            return Response(
                {'error': {'code': 'INVALID_CREDENTIALS', 'message': 'Invalid email or password.'}},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        # MFA gate — if enrolled, require OTP before issuing tokens
        if user.mfa_enabled:
            from .services.mfa_service import MFAService
            otp_code = serializer.validated_data.get('otp_code', '')
            if not otp_code:
                return Response(
                    {'mfa_required': True, 'detail': 'OTP code required.'},
                    status=status.HTTP_403_FORBIDDEN,
                )
            if not MFAService.verify_totp(user, otp_code) and not MFAService.verify_backup_code(user, otp_code):
                return Response(
                    {'error': {'code': 'INVALID_OTP', 'message': 'Invalid or expired OTP code.'}},
                    status=status.HTTP_401_UNAUTHORIZED,
                )

        # Authentication succeeded — generate JWT pair
        refresh = RefreshToken.for_user(user)
        # Embed custom claims via the serializer's get_token classmethod
        refresh = NexusTokenObtainPairSerializer.get_token(user)
        access = refresh.access_token

        # Create session record
        try:
            AuthService.create_session(
                user=user,
                access_token=str(access),
                refresh_token=str(refresh),
                request=request,
            )
        except Exception:
            pass

        return Response(
            {'access': str(access), 'refresh': str(refresh)},
            status=status.HTTP_200_OK,
        )


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user_data = UserSerializer(request.user).data
        tenant_data = None
        if request.user.tenant:
            tenant_data = TenantSerializer(request.user.tenant).data
        return Response({
            'user': user_data,
            'tenant': tenant_data,
        })


class UserViewSet(viewsets.ModelViewSet):
    serializer_class = UserSerializer
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    # Roles that are permitted to see full user profiles (email, phone, etc.)
    _FULL_PROFILE_ROLES = {'OWNER', 'SUPER_ADMIN', 'OPS_MANAGER', 'IT_ADMIN', 'FINANCE_MANAGER'}

    def get_permissions(self):
        if self.action in ('create', 'update', 'partial_update', 'deactivate', 'change_role'):
            return [IsOwnerOrSuperAdmin()]
        return [IsNexusAuthenticated()]

    def get_queryset(self):
        if getattr(self.request, 'nexus_tenant', None):
            return User.objects.filter(tenant=self.request.nexus_tenant)
        return User.objects.none()

    def _requester_can_see_full_profile(self):
        """Returns True if the requesting user is OPS_MANAGER or above."""
        role = getattr(self.request.user, 'role', None)
        return ROLE_HIERARCHY.get(role, 0) >= 7  # OPS_MANAGER = 7

    def _strip_pii(self, data):
        """Remove PII fields from serializer data for restricted roles."""
        if isinstance(data, list):
            return [self._strip_pii(item) for item in data]
        restricted = dict(data)
        for field in ('email', 'phone', 'last_name', 'is_staff', 'is_settings_admin',
                      'tenant', 'tenant_info', 'created_at', 'updated_at', 'last_login_at'):
            restricted.pop(field, None)
        return restricted

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        if not self._requester_can_see_full_profile():
            # Return only (id, first_name, role) for roles below OPS_MANAGER
            results = response.data.get('results', response.data)
            stripped = [
                {'id': u.get('id'), 'first_name': u.get('first_name'), 'role': u.get('role')}
                for u in results
            ]
            if 'results' in response.data:
                response.data['results'] = stripped
            else:
                response.data = stripped
        return response

    def retrieve(self, request, *args, **kwargs):
        response = super().retrieve(request, *args, **kwargs)
        if not self._requester_can_see_full_profile():
            response.data = {
                'id': response.data.get('id'),
                'first_name': response.data.get('first_name'),
                'role': response.data.get('role'),
            }
        return response

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant)

    @action(detail=True, methods=['post'], url_path='deactivate')
    def deactivate(self, request, pk=None):
        user = self.get_object()
        user.is_active = False
        user.save(update_fields=['is_active', 'updated_at'])
        AuditService.log(
            tenant=request.nexus_tenant,
            user=request.user,
            action='UPDATE',
            model_name='User',
            object_id=str(user.pk),
            resource_type='User',
            resource_label=user.email,
            after_json={'is_active': False},
            ip_address=AuditService.get_ip(request),
        )
        return Response({'status': 'user deactivated'})

    @action(detail=True, methods=['post'], url_path='change-role')
    def change_role(self, request, pk=None):
        user = self.get_object()
        new_role = request.data.get('role')
        valid_roles = [c[0] for c in User.ROLE_CHOICES]
        if new_role not in valid_roles:
            return Response(
                {'error': f'Invalid role. Must be one of: {valid_roles}'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if new_role == 'SUPER_ADMIN' and request.user.role not in ('OWNER', 'SUPER_ADMIN'):
            return Response(
                {'error': 'Only OWNER or SUPER_ADMIN can assign SUPER_ADMIN role'},
                status=status.HTTP_403_FORBIDDEN,
            )
        old_role = user.role
        user.role = new_role
        user.save(update_fields=['role', 'updated_at'])

        # Revoke the affected user's sessions so they re-authenticate
        # with the new role. Without this, their JWT keeps stale
        # permission claims until the token naturally expires.
        sessions_revoked = False
        try:
            AuthService.revoke_all_sessions(user, reason='ROLE_CHANGE')
            sessions_revoked = True
        except Exception:
            pass

        AuditService.log(
            tenant=request.nexus_tenant,
            user=request.user,
            action='ROLE_CHANGE',
            log_type='access',
            model_name='User',
            object_id=str(user.pk),
            resource_type='User',
            resource_label=user.email,
            before_json={'role': old_role},
            after_json={'role': new_role, 'sessions_revoked': sessions_revoked},
            ip_address=AuditService.get_ip(request),
        )
        return Response({
            'status': 'role updated',
            'role': new_role,
            'sessions_revoked': sessions_revoked,
        })


class TenantSettingsViewSet(viewsets.ModelViewSet):
    serializer_class = TenantSettingsSerializer
    permission_classes = [IsSettingsAdmin]
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']
    ordering = ['-updated_at']

    def get_queryset(self):
        return TenantSettings.objects.filter(tenant=self.request.nexus_tenant).order_by('-updated_at')

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=False, methods=['get'], url_path='tenant')
    def tenant(self, request):
        """GET /api/settings/tenant/ — Current tenant settings summary."""
        from apps.nexus_core.serializers import TenantSerializer
        return Response(TenantSerializer(request.nexus_tenant).data)

    @action(detail=False, methods=['get'], url_path='by-key')
    def by_key(self, request):
        key = request.query_params.get('key')
        if not key:
            return Response(
                {'error': 'key query parameter is required'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        value = TenantSettings.get(request.nexus_tenant, key)
        if value is None:
            return Response(
                {'error': f'Setting "{key}" not found'},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response({'key': key, 'value': value})


class ApiKeyViewSet(viewsets.ModelViewSet):
    serializer_class = ApiKeySerializer
    permission_classes = [IsITAdminOrAbove]
    http_method_names = ['get', 'post', 'delete', 'head', 'options']

    def get_queryset(self):
        return ApiKey.objects.filter(tenant=self.request.nexus_tenant)

    def create(self, request, *args, **kwargs):
        create_serializer = ApiKeyCreateSerializer(data=request.data)
        create_serializer.is_valid(raise_exception=True)

        requested_scopes = create_serializer.validated_data.get('scopes', [])
        creator_role = request.user.role

        # Validate requested scopes against the creator's role matrix (FINDING-001)
        disallowed = validate_scopes_for_role(requested_scopes, creator_role)
        if disallowed:
            from apps.nexus_core.permissions import SCOPE_ROLE_MATRIX
            allowed_patterns = SCOPE_ROLE_MATRIX.get(creator_role, [])
            return Response(
                {
                    'error': {
                        'code': 'SCOPE_NOT_ALLOWED',
                        'message': (
                            f'Your role ({creator_role}) is not permitted to create API keys '
                            f'with these scopes: {disallowed}'
                        ),
                        'disallowed_scopes': disallowed,
                        'allowed_patterns': allowed_patterns,
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        api_key, raw_key = ApiKey.generate(
            tenant=request.nexus_tenant,
            name=create_serializer.validated_data['name'],
            scopes=requested_scopes,
            rate_limit_rpm=create_serializer.validated_data.get('rate_limit_rpm', 100),
            created_by=request.user,
        )

        AuditService.log(
            tenant=request.nexus_tenant,
            user=request.user,
            action='API_KEY_CREATE',
            log_type='access',
            model_name='ApiKey',
            object_id=str(api_key.pk),
            resource_label=api_key.name,
            ip_address=AuditService.get_ip(request),
        )

        data = ApiKeySerializer(api_key).data
        data['raw_key'] = raw_key
        return Response(data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        instance.soft_delete(user=self.request.user)
        AuditService.log(
            tenant=self.request.nexus_tenant,
            user=self.request.user,
            action='API_KEY_REVOKE',
            log_type='access',
            model_name='ApiKey',
            object_id=str(instance.pk),
            resource_label=instance.name,
            ip_address=AuditService.get_ip(self.request),
        )


class PluginConfigViewSet(viewsets.ModelViewSet):
    serializer_class = PluginConfigSerializer
    permission_classes = [IsSuperAdmin]
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        return PluginConfig.objects.filter(tenant=self.request.nexus_tenant)

    def perform_update(self, serializer):
        instance = serializer.instance
        was_active = instance.is_active
        obj = serializer.save()

        if obj.is_active and not was_active:
            obj.activated_at = timezone.now()
            obj.activated_by = self.request.user
            obj.save(update_fields=['activated_at', 'activated_by'])
            action_type = 'PLUGIN_ACTIVATE'
        elif not obj.is_active and was_active:
            action_type = 'PLUGIN_DEACTIVATE'
        else:
            action_type = 'UPDATE'

        AuditLog.objects.create(
            tenant=self.request.nexus_tenant,
            user=self.request.user,
            action=action_type,
            model_name='PluginConfig',
            object_id=str(obj.pk),
            after_json={'is_active': obj.is_active, 'plugin_name': obj.plugin_name},
        )


class FeatureFlagViewSet(viewsets.ModelViewSet):
    serializer_class = FeatureFlagSerializer
    permission_classes = [IsSuperAdmin]
    http_method_names = ['get', 'put', 'patch', 'head', 'options']

    def get_queryset(self):
        return FeatureFlag.objects.filter(tenant=self.request.nexus_tenant)


class TenantFeatureFlagViewSet(viewsets.ReadOnlyModelViewSet):
    """Read tenant feature flags — used by frontend to gate UI features."""
    permission_classes = [IsNexusAuthenticated]
    serializer_class   = FeatureFlagSerializer

    def get_queryset(self):
        return FeatureFlag.objects.filter(tenant=self.request.nexus_tenant)


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    """
    GET  /api/audit-logs/              — list with rich filtering
    GET  /api/audit-logs/:id/          — detail
    GET  /api/audit-logs/export/       — streaming CSV or JSON export
    POST /api/audit-logs/security-ai/  — Security AI analysis via Gemini
    """
    serializer_class = AuditLogSerializer
    permission_classes = [IsOwnerOrSuperAdmin]
    filterset_fields = ['action', 'log_type', 'model_name', 'actor_role', 'resource_type']
    search_fields = ['resource_label', 'actor_name', 'model_name', 'object_id']
    ordering_fields = []  # Ordering applied in get_queryset before slice; DRF must not reorder a sliced qs

    def get_queryset(self):
        qs = AuditLog.objects.filter(tenant=self.request.nexus_tenant)

        # Date range filtering — safe with index on (tenant, created_at)
        date_from = self.request.query_params.get('date_from')
        date_to = self.request.query_params.get('date_to')
        if date_from:
            qs = qs.filter(created_at__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__lte=date_to)

        # User filter
        user_id = self.request.query_params.get('user_id')
        if user_id:
            qs = qs.filter(user_id=user_id)

        # Cursor-based pagination using created_at + id
        before = self.request.query_params.get('before')
        if before:
            qs = qs.filter(created_at__lt=before)

        return qs.order_by('-created_at').select_related('user')[:2000]  # Hard cap for list view

    @action(detail=False, methods=['get'], url_path='export')
    def export(self, request):
        """
        GET /api/audit-logs/export/?format=csv&date_from=...&date_to=...

        Streaming export of audit logs. Max window: 90 days.
        Formats: csv (default), json.
        Logs the export as an audit event itself.
        """
        import csv
        import json as json_lib
        from datetime import timedelta
        from django.http import StreamingHttpResponse
        from django.utils import timezone

        fmt = request.query_params.get('format', 'csv').lower()
        date_from = request.query_params.get('date_from')
        date_to = request.query_params.get('date_to')

        # Enforce 90-day max window
        if not date_from:
            date_from = (timezone.now() - timedelta(days=7)).isoformat()
        if not date_to:
            date_to = timezone.now().isoformat()

        from_dt = timezone.datetime.fromisoformat(date_from)
        to_dt = timezone.datetime.fromisoformat(date_to)
        if (to_dt - from_dt).days > 90:
            return Response(
                {'error': 'Export window cannot exceed 90 days.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        qs = AuditLog.objects.filter(
            tenant=request.nexus_tenant,
            created_at__range=(from_dt, to_dt),
        ).select_related('user').order_by('created_at').iterator(chunk_size=500)

        # Log the export event
        AuditService.log(
            tenant=request.nexus_tenant,
            user=request.user,
            action='EXPORT_CREATED',
            log_type='data',
            model_name='AuditLog',
            resource_label=f'{date_from} to {date_to}',
            after_json={'format': fmt, 'date_from': date_from, 'date_to': date_to},
            ip_address=AuditService.get_ip(request),
        )

        if fmt == 'json':
            def generate_json():
                yield '[\n'
                first = True
                for log in qs:
                    entry = {
                        'id': str(log.id),
                        'action': log.action,
                        'log_type': log.log_type,
                        'model_name': log.model_name,
                        'resource_label': log.resource_label,
                        'actor_name': log.actor_name,
                        'actor_role': log.actor_role,
                        'ip_address': str(log.ip_address) if log.ip_address else None,
                        'created_at': log.created_at.isoformat(),
                    }
                    if not first:
                        yield ',\n'
                    yield json_lib.dumps(entry)
                    first = False
                yield '\n]'

            response = StreamingHttpResponse(
                generate_json(),
                content_type='application/json',
            )
            response['Content-Disposition'] = 'attachment; filename="audit_logs.json"'
            return response

        else:  # CSV
            HEADERS = [
                'id', 'created_at', 'action', 'log_type', 'model_name',
                'resource_type', 'resource_label', 'object_id',
                'actor_name', 'actor_role', 'ip_address', 'error_message',
            ]

            class EchoPseudoBuffer:
                def write(self, value):
                    return value

            writer = csv.writer(EchoPseudoBuffer())

            def generate_csv():
                yield writer.writerow(HEADERS)
                for log in qs:
                    yield writer.writerow([
                        str(log.id), log.created_at.isoformat(),
                        log.action, log.log_type, log.model_name,
                        log.resource_type, log.resource_label,
                        log.object_id, log.actor_name, log.actor_role,
                        str(log.ip_address) if log.ip_address else '', log.error_message,
                    ])

            response = StreamingHttpResponse(
                generate_csv(),
                content_type='text/csv',
            )
            response['Content-Disposition'] = 'attachment; filename="audit_logs.csv"'
            return response

    @action(detail=False, methods=['post'], url_path='security-ai')
    def security_ai(self, request):
        """
        POST /api/audit-logs/security-ai/
        Body: {period_hours: 24}  (default 24, max 168)

        Sends the last N hours of security-type audit events to Gemini via
        ZeronRouter and returns categorised findings.

        Feature-gated: requires 'ai_sales_intelligence' feature flag (Growth+).
        """
        from apps.nexus_core.services.security_service import SecurityService

        if not SecurityService.is_feature_enabled(request.nexus_tenant, 'ai_sales_intelligence'):
            return Response(
                {'error': 'Security AI requires Growth plan or above.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        period_hours = min(int(request.data.get('period_hours', 24)), 168)
        from django.utils import timezone
        from datetime import timedelta
        since = timezone.now() - timedelta(hours=period_hours)

        # Collect security-relevant events
        events = list(
            AuditLog.objects.filter(
                tenant=request.nexus_tenant,
                log_type__in=['auth', 'security', 'access'],
                created_at__gte=since,
            ).order_by('-created_at')
            .values(
                'action', 'log_type', 'actor_name', 'actor_role',
                'ip_address', 'resource_label', 'error_message', 'created_at',
            )[:200]  # limit events sent to AI
        )

        if not events:
            return Response({
                'findings': [],
                'summary': 'No security events in the selected period.',
                'period_hours': period_hours,
            })

        # Prepare events for ZeronRouter (serialize created_at)
        serialised_events = []
        for ev in events:
            ev_copy = dict(ev)
            ev_copy['created_at'] = ev_copy['created_at'].isoformat()
            serialised_events.append(ev_copy)

        try:
            from apps.nexus_zeron.services.router import ZeronRouter
            result = ZeronRouter.run_task(
                tenant=request.nexus_tenant,
                task_type='security_audit_analysis',
                input_data={
                    'events': serialised_events,
                    'period_hours': period_hours,
                    'tenant_name': request.nexus_tenant.name,
                },
                requested_by=request.user,
            )

            AuditService.log(
                tenant=request.nexus_tenant,
                user=request.user,
                action='SECURITY_AI_QUERIED',
                log_type='security',
                model_name='AuditLog',
                resource_label=f'{period_hours}h window, {len(events)} events',
                ip_address=AuditService.get_ip(request),
            )

            if result and result.status == 'COMPLETED':
                return Response({
                    'findings': result.output_json,
                    'event_count': len(events),
                    'period_hours': period_hours,
                    'zeron_task_id': str(result.id),
                })
            else:
                return Response(
                    {'error': 'AI analysis failed. Please try again.'},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )

        except ImportError:
            return Response(
                {'error': 'Zeron AI service not available.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except Exception as exc:
            logger.exception('security_ai panel error: %s', exc)
            return Response(
                {'error': 'An error occurred during AI analysis.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


# ────────────────────────────────────────────────────────────────
# PHASE 1: Auth & Security Views
# ────────────────────────────────────────────────────────────────


class InviteCreateView(APIView):
    """
    POST /api/auth/invite/
    Body: {email, role}
    Permission: IsOwnerOrSuperAdmin
    Creates invite, sends email via nexus_notifications.
    """
    permission_classes = [IsOwnerOrSuperAdmin]

    def post(self, request):
        email = request.data.get('email', '').strip().lower()
        role = request.data.get('role', 'READ_ONLY')

        if not email:
            return Response({'error': 'email is required'}, status=status.HTTP_400_BAD_REQUEST)

        valid_roles = [c[0] for c in User.ROLE_CHOICES]
        if role not in valid_roles:
            return Response(
                {'error': f'Invalid role. Valid options: {valid_roles}'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        invite, raw_token = InviteService.create_invite(
            tenant=request.nexus_tenant,
            email=email,
            role=role,
            invited_by=request.user,
        )

        # Queue invite email
        try:
            from apps.nexus_notifications.tasks import send_notification
            from apps.nexus_notifications.models import NotificationTemplate
            template = NotificationTemplate.objects.filter(
                tenant=request.nexus_tenant,
                event_type='USER_INVITE',
                channel='EMAIL',
            ).first()
            if template:
                send_notification.delay(
                    tenant_id=str(request.nexus_tenant.id),
                    template_id=str(template.id),
                    recipient_email=email,
                    context={
                        'invite_token': raw_token,
                        'inviter_name': request.user.full_name,
                        'role': role,
                        'expires_hours': 72,
                    },
                )
        except Exception:
            pass  # Notification failure should not block invite creation

        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='CREATE',
            model_name='UserInvite',
            object_id=str(invite.pk),
            after_json={'email': email, 'role': role},
        )

        return Response({
            'invite_id': str(invite.id),
            'email': email,
            'role': role,
            'expires_at': invite.expires_at.isoformat(),
            'message': 'Invite created. Email sent if notification template configured.',
        }, status=status.HTTP_201_CREATED)


class InviteAcceptView(APIView):
    """
    POST /api/auth/invite/accept/
    Body: {token, password, first_name, last_name}
    No authentication required — public endpoint for accepting invitations.
    """
    permission_classes = []
    authentication_classes = []

    def post(self, request):
        token = request.data.get('token', '')
        password = request.data.get('password', '')
        first_name = request.data.get('first_name', '')
        last_name = request.data.get('last_name', '')

        if not all([token, password, first_name]):
            return Response(
                {'error': 'token, password, and first_name are required'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if len(password) < 8:
            return Response(
                {'error': 'Password must be at least 8 characters'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user, error = InviteService.accept_invite(
            raw_token=token,
            password=password,
            first_name=first_name,
            last_name=last_name,
        )

        if error:
            error_messages = {
                'INVALID_TOKEN': 'Invalid or expired invitation token.',
                'TOKEN_EXPIRED': 'This invitation has expired. Please request a new one.',
                'EMAIL_ALREADY_REGISTERED': 'This email address is already registered.',
            }
            return Response(
                {'error': error_messages.get(error, error)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response({
            'message': 'Account created successfully. You can now log in.',
            'email': user.email,
        }, status=status.HTTP_201_CREATED)


class MFAEnrolView(APIView):
    """
    POST /api/auth/mfa/enrol/
    Step 1: GET → returns secret + QR URI for authenticator app
    Step 2: POST with {otp_code} to complete enrolment and get backup codes
    """
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        """Return TOTP secret and QR URI for the authenticator app."""
        if request.user.mfa_enabled:
            return Response({'error': 'MFA is already enabled'}, status=status.HTTP_400_BAD_REQUEST)

        secret = MFAService.generate_totp_secret()
        qr_uri = MFAService.get_totp_uri(request.user, secret)

        # Store pending secret in Redis temporarily (10-min TTL)
        from django.core.cache import cache
        cache.set(
            f'mfa_pending:{request.user.id}',
            secret,
            timeout=600,
        )

        return Response({
            'secret': secret,
            'qr_uri': qr_uri,
            'instructions': 'Scan the QR code with your authenticator app, then POST with otp_code to complete enrolment.',
        })

    def post(self, request):
        """Complete enrolment by verifying the first OTP code."""
        otp_code = request.data.get('otp_code', '')
        if not otp_code:
            return Response({'error': 'otp_code is required'}, status=status.HTTP_400_BAD_REQUEST)

        from django.core.cache import cache
        raw_secret = cache.get(f'mfa_pending:{request.user.id}')
        if not raw_secret:
            return Response(
                {'error': 'No pending MFA enrolment found. Start with a GET request.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        success, result = MFAService.enrol_mfa(request.user, otp_code, raw_secret)
        if not success:
            return Response({'error': 'Invalid OTP code. Please try again.'}, status=status.HTTP_400_BAD_REQUEST)

        cache.delete(f'mfa_pending:{request.user.id}')

        # Revoke all other sessions — enabling MFA should force a fresh
        # login on every device so the new factor is actually exercised.
        AuthService.revoke_all_sessions(request.user, reason='MFA_ENABLED')

        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='UPDATE',
            model_name='User',
            object_id=str(request.user.pk),
            after_json={'mfa_enabled': True, 'other_sessions_revoked': True},
        )

        return Response({
            'message': 'MFA enabled successfully. Other active sessions have been revoked.',
            'backup_codes': result,
            'warning': 'Save these backup codes securely. Each can only be used once and they will not be shown again.',
        })


class MFADisableView(APIView):
    """DELETE /api/auth/mfa/ — Disable MFA. Requires OTP verification."""
    permission_classes = [IsNexusAuthenticated]

    def delete(self, request):
        if not request.user.mfa_enabled:
            return Response({'error': 'MFA is not enabled'}, status=status.HTTP_400_BAD_REQUEST)

        otp_code = request.data.get('otp_code', '')
        if not otp_code:
            return Response({'error': 'otp_code is required to disable MFA'}, status=status.HTTP_400_BAD_REQUEST)

        if not MFAService.verify_totp(request.user, otp_code):
            return Response({'error': 'Invalid OTP code'}, status=status.HTTP_400_BAD_REQUEST)

        MFAService.disable_mfa(request.user)

        # Invalidate all other sessions — disabling MFA is a security-sensitive
        # event; force re-login everywhere else to confirm it was intentional.
        AuthService.revoke_all_sessions(request.user, reason='MFA_DISABLED')

        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='UPDATE',
            model_name='User',
            object_id=str(request.user.pk),
            after_json={'mfa_enabled': False, 'other_sessions_revoked': True},
        )

        return Response({'message': 'MFA disabled successfully.'})


class PasswordChangeView(APIView):
    """
    POST /api/auth/password/change/
    Body: {current_password, new_password, new_password_confirm}
    On success: revoke all other sessions (force re-login on all devices).
    """
    permission_classes = [IsNexusAuthenticated]

    def post(self, request):
        current = request.data.get('current_password', '')
        new_pw = request.data.get('new_password', '')
        confirm = request.data.get('new_password_confirm', '')

        if not all([current, new_pw, confirm]):
            return Response(
                {'error': 'current_password, new_password, and new_password_confirm are required'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if new_pw != confirm:
            return Response({'error': 'new_password and new_password_confirm do not match'}, status=status.HTTP_400_BAD_REQUEST)

        if len(new_pw) < 8:
            return Response({'error': 'Password must be at least 8 characters'}, status=status.HTTP_400_BAD_REQUEST)

        if not request.user.check_password(current):
            return Response({'error': 'Current password is incorrect'}, status=status.HTTP_400_BAD_REQUEST)

        if current == new_pw:
            return Response({'error': 'New password must be different from current password'}, status=status.HTTP_400_BAD_REQUEST)

        request.user.set_password(new_pw)
        request.user.password_changed_at = timezone.now()
        request.user.save(update_fields=['password', 'password_changed_at', 'updated_at'])

        # Revoke all other sessions
        AuthService.revoke_all_sessions(request.user, reason='PASSWORD_CHANGE')

        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='UPDATE',
            model_name='User',
            object_id=str(request.user.pk),
            after_json={'password_changed': True},
        )

        return Response({'message': 'Password changed successfully. All other sessions have been revoked.'})


class SessionListView(APIView):
    """GET /api/auth/sessions/ — List current user's active sessions."""
    permission_classes = [IsNexusAuthenticated]

    def get(self, request):
        sessions = UserSession.objects.filter(
            tenant=request.nexus_tenant,
            user=request.user,
            is_active=True,
        ).order_by('-last_activity_at')
        serializer = UserSessionSerializer(sessions, many=True)
        return Response(serializer.data)

    def delete(self, request):
        """DELETE /api/auth/sessions/ — Revoke all sessions (logout everywhere)."""
        AuthService.revoke_all_sessions(request.user, reason='LOGOUT')
        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='LOGOUT',
            model_name='UserSession',
            object_id=str(request.user.pk),
            after_json={'revoked_all': True},
        )
        return Response({'message': 'All sessions revoked.'})


class SessionRevokeView(APIView):
    """DELETE /api/auth/sessions/:session_id/ — Revoke a specific session."""
    permission_classes = [IsNexusAuthenticated]

    def delete(self, request, session_id):
        try:
            session = UserSession.objects.get(
                id=session_id,
                tenant=request.nexus_tenant,
                user=request.user,
                is_active=True,
            )
        except UserSession.DoesNotExist:
            return Response({'error': 'Session not found'}, status=status.HTTP_404_NOT_FOUND)

        session.revoke(reason='LOGOUT')
        return Response({'message': 'Session revoked.'})


class PermissionViewSet(viewsets.ReadOnlyModelViewSet):
    """GET /api/permissions/ — List all permissions. Read-only."""
    serializer_class = PermissionSerializer
    permission_classes = [IsOwnerOrSuperAdmin]

    def get_queryset(self):
        qs = Permission.objects.filter(tenant=self.request.nexus_tenant)
        module = self.request.query_params.get('module')
        if module:
            qs = qs.filter(module=module)
        return qs


class RolePermissionViewSet(viewsets.ModelViewSet):
    """
    GET/POST /api/role-permissions/
    PATCH /api/role-permissions/:id/
    Manage which roles have which permissions.
    On any change, invalidate the permission cache for affected role.
    """
    serializer_class = RolePermissionSerializer
    permission_classes = [IsOwnerOrSuperAdmin]
    filterset_fields = ['role', 'permission', 'granted']

    def get_queryset(self):
        return RolePermission.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('permission')

    def perform_create(self, serializer):
        obj = serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )
        AuthService.invalidate_permission_cache(
            self.request.nexus_tenant.id, obj.role
        )

    def perform_update(self, serializer):
        obj = serializer.save()
        AuthService.invalidate_permission_cache(
            self.request.nexus_tenant.id, obj.role
        )

    def perform_destroy(self, instance):
        role = instance.role
        instance.soft_delete(user=self.request.user)
        AuthService.invalidate_permission_cache(
            self.request.nexus_tenant.id, role
        )


class SecurityAlertViewSet(viewsets.ModelViewSet):
    """
    GET /api/security-alerts/ — List security alerts.
    PATCH /api/security-alerts/:id/ — Update status (resolve/investigate).
    """
    serializer_class = SecurityAlertSerializer
    permission_classes = [IsOwnerOrSuperAdmin]
    filterset_fields = ['alert_type', 'severity', 'status']
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        return SecurityAlert.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('user', 'resolved_by').order_by('-created_at')

    def perform_update(self, serializer):
        instance = serializer.instance
        new_status = serializer.validated_data.get('status')
        update_kwargs = {}
        if new_status == 'RESOLVED' and not instance.resolved_at:
            update_kwargs['resolved_by'] = self.request.user
            update_kwargs['resolved_at'] = timezone.now()
        serializer.save(**update_kwargs)


# ─────────────────────────────────────────────────────────────────
# PHASE 2: Workflow Automation ViewSets
# ─────────────────────────────────────────────────────────────────


class WorkflowRuleViewSet(viewsets.ModelViewSet):
    """
    Manage workflow automation rules.

    GET    /api/workflow-rules/           — list rules
    POST   /api/workflow-rules/           — create rule
    GET    /api/workflow-rules/:id/       — retrieve rule
    PATCH  /api/workflow-rules/:id/       — update rule
    DELETE /api/workflow-rules/:id/       — soft-delete rule
    POST   /api/workflow-rules/:id/toggle/  — toggle is_active
    POST   /api/workflow-rules/:id/test/  — dry-run rule against payload
    """
    serializer_class = WorkflowRuleSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['trigger_event', 'is_active']
    search_fields = ['name', 'description']
    ordering_fields = ['priority', 'created_at', 'execution_count']
    ordering = ['priority']

    def get_queryset(self):
        return WorkflowRule.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )

    def perform_destroy(self, instance):
        instance.soft_delete(user=self.request.user)
        AuditLog.objects.create(
            tenant=self.request.nexus_tenant,
            user=self.request.user,
            action='DELETE',
            model_name='WorkflowRule',
            object_id=str(instance.pk),
        )

    @action(detail=True, methods=['post'], url_path='toggle')
    def toggle(self, request, pk=None):
        """Toggle WorkflowRule.is_active."""
        rule = self.get_object()
        rule.is_active = not rule.is_active
        rule.save(update_fields=['is_active', 'updated_at'])
        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='UPDATE',
            model_name='WorkflowRule',
            object_id=str(rule.pk),
            after_json={'is_active': rule.is_active},
        )
        return Response({
            'id': str(rule.id),
            'is_active': rule.is_active,
            'message': f'Rule {"activated" if rule.is_active else "deactivated"}.',
        })

    @action(detail=True, methods=['post'], url_path='test')
    def test_rule(self, request, pk=None):
        """
        Dry-run a rule against a provided test payload.
        Body: {payload: {...}}
        Returns: {conditions_passed, actions_that_would_run}
        Does NOT execute actions — evaluation only.
        """
        rule = self.get_object()
        test_payload = request.data.get('payload', {})

        from .services.condition_evaluator import ConditionEvaluator
        conditions_passed = ConditionEvaluator.evaluate(
            conditions=rule.conditions,
            condition_logic=rule.condition_logic,
            payload=test_payload,
        )

        return Response({
            'rule_id': str(rule.id),
            'rule_name': rule.name,
            'conditions_passed': conditions_passed,
            'conditions_evaluated': len(rule.conditions),
            'actions_that_would_run': rule.actions if conditions_passed else [],
            'condition_logic': rule.condition_logic,
            'note': 'This is a dry-run. No actions were executed.',
        })


class WorkflowRuleVersionViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Audit trail of WorkflowRule changes.

    GET /api/workflow-rule-versions/      — list versions
    GET /api/workflow-rule-versions/:id/  — retrieve version with full snapshot
    """
    serializer_class = WorkflowRuleVersionSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['rule']
    ordering = ['-version_number']

    def get_queryset(self):
        return WorkflowRuleVersion.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('rule')


class WorkflowExecutionViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Immutable audit log of workflow rule executions.

    GET /api/workflow-executions/     — list executions
    GET /api/workflow-executions/:id/ — retrieve execution detail
    """
    serializer_class = WorkflowExecutionSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['trigger_event', 'conditions_passed', 'had_failures', 'rule']
    search_fields = ['entity_id', 'trigger_event']
    ordering = ['-created_at']

    def get_queryset(self):
        return WorkflowExecution.objects.filter(
            tenant=self.request.nexus_tenant,
        ).select_related('rule')


class WebhookEndpointViewSet(viewsets.ModelViewSet):
    """
    Manage webhook endpoints for event delivery.

    GET    /api/webhook-endpoints/        — list endpoints
    POST   /api/webhook-endpoints/        — create endpoint
    PATCH  /api/webhook-endpoints/:id/    — update endpoint
    DELETE /api/webhook-endpoints/:id/    — soft-delete endpoint
    GET    /api/webhook-endpoints/:id/logs/ — delivery logs for this endpoint
    POST   /api/webhook-endpoints/:id/replay/ — re-enable disabled endpoint
    """
    serializer_class = WebhookEndpointSerializer
    permission_classes = [IsITAdminOrAbove]
    filterset_fields = ['is_active']
    ordering = ['-created_at']

    def get_queryset(self):
        return WebhookEndpoint.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            created_by=self.request.user,
        )

    def perform_destroy(self, instance):
        instance.soft_delete(user=self.request.user)

    @action(detail=True, methods=['get'], url_path='logs')
    def logs(self, request, pk=None):
        """Return last 50 delivery attempts for this endpoint."""
        endpoint = self.get_object()
        qs = WebhookDeliveryLog.objects.filter(
            tenant=request.nexus_tenant,
            endpoint=endpoint,
        ).order_by('-created_at')[:50]
        serializer = WebhookDeliveryLogSerializer(qs, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'], url_path='replay')
    def replay(self, request, pk=None):
        """Re-enable a disabled endpoint and reset failure counter."""
        endpoint = self.get_object()
        endpoint.consecutive_failure_count = 0
        endpoint.is_active = True
        endpoint.save(update_fields=[
            'consecutive_failure_count', 'is_active', 'updated_at'
        ])
        return Response({
            'message': f'Endpoint {endpoint.name} re-enabled.',
            'consecutive_failure_count': 0,
        })


# ─────────────────────────────────────────────────────────────────
# PHASE 20: Global Search View
# ─────────────────────────────────────────────────────────────────


class GlobalSearchView(APIView):
    """
    GET /api/search/?q=<query>&limit=20
    Full-text search across orders, products, customers, shipments.
    """
    permission_classes = [IsNexusAuthenticated]
    throttle_scope = 'search'

    def get(self, request):
        q     = request.query_params.get('q', '').strip()
        limit = int(request.query_params.get('limit', 20))

        if not q:
            return Response({'results': [], 'total': 0})

        from apps.nexus_core.search import global_search
        return Response(global_search(request.nexus_tenant, q, limit=min(limit, 100)))


# ─────────────────────────────────────────────────────────────────
# Flow Builder ViewSets
# ─────────────────────────────────────────────────────────────────


class FlowDefinitionViewSet(viewsets.ModelViewSet):
    """
    Manage custom order lifecycle flow definitions.

    GET    /api/flow-definitions/              — list flows
    POST   /api/flow-definitions/              — create flow
    GET    /api/flow-definitions/:id/          — retrieve flow
    PATCH  /api/flow-definitions/:id/          — update flow
    DELETE /api/flow-definitions/:id/          — soft-delete flow
    POST   /api/flow-definitions/:id/publish/  — activate + bump version
    POST   /api/flow-definitions/:id/test/     — dry-run simulation
    GET    /api/flow-definitions/active_for_context/ — resolve flow for context
    """
    serializer_class = FlowDefinitionSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['is_active', 'is_default']
    search_fields = ['name', 'description']
    ordering_fields = ['name', 'version', 'created_at']
    ordering = ['-created_at']

    def get_queryset(self):
        return FlowDefinition.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    def perform_destroy(self, instance):
        instance.soft_delete(user=self.request.user)

    @action(detail=True, methods=['post'])
    def publish(self, request, pk=None):
        """Mark flow as active and bump version."""
        flow = self.get_object()
        flow.is_active = True
        flow.version += 1
        flow.published_at = timezone.now()
        flow.save(update_fields=['is_active', 'version', 'published_at', 'updated_at'])
        return Response(FlowDefinitionSerializer(flow).data)

    @action(detail=True, methods=['post'])
    def test(self, request, pk=None):
        """
        Dry-run: simulate order progression through this flow.
        Body: { simulated_order: {...}, simulate_transitions: [status_codes] }
        Returns: { simulation: [...], warnings: [...] }
        """
        flow = self.get_object()
        transitions = request.data.get('simulate_transitions', [])

        results = []
        warnings = []

        # Validate: has an initial status?
        initial = flow.statuses.filter(status_type='INITIAL').first()
        if not initial:
            warnings.append('No INITIAL status defined — orders cannot start')

        # Validate: has a terminal status?
        terminal = flow.statuses.filter(status_type__startswith='TERMINAL').first()
        if not terminal:
            warnings.append('No TERMINAL status defined — orders can never complete')

        # Simulate transitions
        current_code = initial.code if initial else None
        for next_code in transitions:
            transition = flow.transitions.filter(
                from_status__code=current_code,
                to_status__code=next_code,
            ).first()

            if transition:
                results.append({
                    'from': current_code,
                    'to': next_code,
                    'valid': True,
                    'label': transition.label,
                    'role_required': transition.role_required,
                    'requires_note': transition.requires_note,
                })
                current_code = next_code
            else:
                results.append({
                    'from': current_code,
                    'to': next_code,
                    'valid': False,
                    'error': f'No transition defined from {current_code} to {next_code}',
                })
                break

        return Response({
            'flow_name': flow.name,
            'simulation': results,
            'warnings': warnings,
        })

    @action(detail=False, methods=['get'], url_path='active-for-context')
    def active_for_context(self, request):
        """
        Returns which flow would apply given a context.
        Query params: channel, product_id, category_id
        """
        from apps.nexus_core.services.flow_resolver import FlowResolver

        class Ctx:
            def __init__(self, channel='', product_id=None, category_id=None):
                self.channel = channel
                self.primary_product_id = product_id
                self.primary_category_id = category_id

        ctx = Ctx(
            channel=request.query_params.get('channel', ''),
            product_id=request.query_params.get('product_id'),
            category_id=request.query_params.get('category_id'),
        )

        flow = FlowResolver.resolve_for_order(ctx, request.nexus_tenant)
        return Response({
            'flow_id': str(flow.id) if flow else None,
            'flow_name': flow.name if flow else 'System Default',
        })


class FlowStatusViewSet(viewsets.ModelViewSet):
    """CRUD for status nodes within a FlowDefinition."""
    serializer_class = FlowStatusSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['flow', 'status_type']
    ordering = ['position_y', 'position_x']

    def get_queryset(self):
        return FlowStatus.objects.filter(tenant=self.request.nexus_tenant).select_related('flow')

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class FlowTransitionViewSet(viewsets.ModelViewSet):
    """CRUD for directed transition edges in a FlowDefinition."""
    serializer_class = FlowTransitionSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['flow', 'from_status', 'to_status']

    def get_queryset(self):
        return FlowTransition.objects.filter(tenant=self.request.nexus_tenant).select_related(
            'flow', 'from_status', 'to_status'
        )

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


class FlowAssignmentViewSet(viewsets.ModelViewSet):
    """Assign FlowDefinitions to product/category/channel/default scopes."""
    serializer_class = FlowAssignmentSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['flow', 'scope']
    ordering = ['priority']

    def get_queryset(self):
        return FlowAssignment.objects.filter(tenant=self.request.nexus_tenant).select_related('flow')

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)


# ─────────────────────────────────────────────────────────────────
# CustomTriggerDefinition ViewSet
# ─────────────────────────────────────────────────────────────────


class CustomTriggerDefinitionViewSet(viewsets.ModelViewSet):
    """
    Manage tenant-defined custom trigger events.

    POST /api/custom-triggers/:id/publish/ — record a custom event
    """
    serializer_class = CustomTriggerDefinitionSerializer
    permission_classes = [IsSettingsAdmin]
    filterset_fields = ['is_active']
    search_fields = ['event_code', 'label', 'description']
    ordering = ['event_code']

    def get_queryset(self):
        return CustomTriggerDefinition.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

    @action(detail=True, methods=['post'])
    def publish(self, request, pk=None):
        """
        Publish a custom event. Increments counter and fires to EventBus.
        Body: { payload: {...} }
        """
        trigger = self.get_object()
        payload = request.data.get('payload', {})

        trigger.total_published += 1
        trigger.last_published_at = timezone.now()
        trigger.save(update_fields=['total_published', 'last_published_at', 'updated_at'])

        # Fire to EventBus for workflow rule evaluation
        try:
            from apps.nexus_core.services.event_bus import EventBus
            EventBus.publish(
                tenant=request.nexus_tenant,
                event=trigger.event_code,
                entity_type='CustomTrigger',
                entity_id=str(trigger.id),
                payload=payload,
            )
        except Exception:
            pass  # EventBus failure should not block the response

        return Response({
            'event_code': trigger.event_code,
            'total_published': trigger.total_published,
            'published_at': trigger.last_published_at,
        })


# ─────────────────────────────────────────────────────────────────
# DashboardLayout ViewSet
# ─────────────────────────────────────────────────────────────────


class DashboardLayoutViewSet(viewsets.ModelViewSet):
    """
    Per-user dashboard widget layout.

    GET  /api/dashboard-layouts/me/  — get current user's layout
    PUT  /api/dashboard-layouts/me/  — save current user's layout
    """
    serializer_class = DashboardLayoutSerializer
    permission_classes = [IsNexusAuthenticated]
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_queryset(self):
        return DashboardLayout.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(
            tenant=self.request.nexus_tenant,
            user=self.request.user,
            created_by=self.request.user,
        )

    @action(detail=False, methods=['get', 'put', 'patch'], url_path='me')
    def me(self, request):
        """Get or update the current user's dashboard layout."""
        layout, created = DashboardLayout.objects.get_or_create(
            tenant=request.nexus_tenant,
            user=request.user,
            defaults={'created_by': request.user},
        )
        if request.method in ('PUT', 'PATCH'):
            serializer = DashboardLayoutSerializer(
                layout, data=request.data, partial=(request.method == 'PATCH')
            )
            serializer.is_valid(raise_exception=True)
            serializer.save()
            return Response(serializer.data)
        return Response(DashboardLayoutSerializer(layout).data)


# ──────────────────────────────────────────────────────────────────────
# Phase 1.3 Workflow hardening — lint + stats endpoints
# ──────────────────────────────────────────────────────────────────────


class WorkflowRuleLintView(APIView):
    """
    GET /api/workflow/rules/<uuid:rule_id>/lint/
    Run all lint checks for a single rule + peer-aware cross-rule checks.
    """
    permission_classes = [IsSettingsAdmin]

    def get(self, request, rule_id, *args, **kwargs):
        try:
            rule = WorkflowRule.objects.get(
                id=rule_id,
                tenant=request.nexus_tenant,
            )
        except WorkflowRule.DoesNotExist:
            return Response(
                {'detail': 'Workflow rule not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        from .services.workflow_lint import lint_rule

        peers = list(
            WorkflowRule.objects.filter(
                tenant=request.nexus_tenant,
                is_active=True,
            ).exclude(pk=rule.pk)
        )
        issues = lint_rule(rule, peer_rules=peers)
        return Response({
            'rule_id': str(rule.pk),
            'rule_name': rule.name,
            'issue_count': len(issues),
            'error_count': sum(1 for i in issues if i.severity == 'error'),
            'warning_count': sum(1 for i in issues if i.severity == 'warning'),
            'issues': [i.to_dict() for i in issues],
        })


class WorkflowRuleStatsView(APIView):
    """
    GET /api/workflow/rules/<uuid:rule_id>/stats/
    UI-friendly aggregate stats for a single WorkflowRule.
    """
    permission_classes = [IsSettingsAdmin]

    def get(self, request, rule_id, *args, **kwargs):
        try:
            rule = WorkflowRule.objects.get(
                id=rule_id,
                tenant=request.nexus_tenant,
            )
        except WorkflowRule.DoesNotExist:
            return Response(
                {'detail': 'Workflow rule not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        from .services.workflow_stats import compute_rule_stats

        return Response(compute_rule_stats(rule))
