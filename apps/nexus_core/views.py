from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import ApiKey, AuditLog, FeatureFlag, PluginConfig, TenantSettings, User
from .permissions import (
    IsITAdminOrAbove,
    IsNexusAuthenticated,
    IsOwnerOrSuperAdmin,
    IsSettingsAdmin,
    IsSuperAdmin,
)
from .serializers import (
    ApiKeyCreateSerializer,
    ApiKeySerializer,
    AuditLogSerializer,
    FeatureFlagSerializer,
    NexusTokenObtainPairSerializer,
    PluginConfigSerializer,
    TenantSerializer,
    TenantSettingsSerializer,
    UserSerializer,
)


class NexusTokenObtainPairView(TokenObtainPairView):
    serializer_class = NexusTokenObtainPairSerializer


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

    def get_permissions(self):
        if self.action in ('create', 'update', 'partial_update', 'deactivate', 'change_role'):
            return [IsOwnerOrSuperAdmin()]
        return [IsNexusAuthenticated()]

    def get_queryset(self):
        if getattr(self.request, 'nexus_tenant', None):
            return User.objects.filter(tenant=self.request.nexus_tenant)
        return User.objects.none()

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant)

    @action(detail=True, methods=['post'], url_path='deactivate')
    def deactivate(self, request, pk=None):
        user = self.get_object()
        user.is_active = False
        user.save(update_fields=['is_active', 'updated_at'])
        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='UPDATE',
            model_name='User',
            object_id=str(user.pk),
            after_json={'is_active': False},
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
        old_role = user.role
        user.role = new_role
        user.save(update_fields=['role', 'updated_at'])
        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='ROLE_CHANGE',
            model_name='User',
            object_id=str(user.pk),
            before_json={'role': old_role},
            after_json={'role': new_role},
        )
        return Response({'status': 'role updated', 'role': new_role})


class TenantSettingsViewSet(viewsets.ModelViewSet):
    serializer_class = TenantSettingsSerializer
    permission_classes = [IsSettingsAdmin]
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_queryset(self):
        return TenantSettings.objects.filter(tenant=self.request.nexus_tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.nexus_tenant, created_by=self.request.user)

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

        api_key, raw_key = ApiKey.generate(
            tenant=request.nexus_tenant,
            name=create_serializer.validated_data['name'],
            scopes=create_serializer.validated_data.get('scopes', []),
            rate_limit_rpm=create_serializer.validated_data.get('rate_limit_rpm', 100),
            created_by=request.user,
        )

        AuditLog.objects.create(
            tenant=request.nexus_tenant,
            user=request.user,
            action='API_KEY_CREATE',
            model_name='ApiKey',
            object_id=str(api_key.pk),
        )

        data = ApiKeySerializer(api_key).data
        data['raw_key'] = raw_key
        return Response(data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        instance.soft_delete(user=self.request.user)
        AuditLog.objects.create(
            tenant=self.request.nexus_tenant,
            user=self.request.user,
            action='API_KEY_REVOKE',
            model_name='ApiKey',
            object_id=str(instance.pk),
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


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AuditLogSerializer
    permission_classes = [IsOwnerOrSuperAdmin]
    filterset_fields = ['action', 'model_name', 'user']

    def get_queryset(self):
        qs = AuditLog.objects.filter(tenant=self.request.nexus_tenant)
        date_from = self.request.query_params.get('date_from')
        date_to = self.request.query_params.get('date_to')
        if date_from:
            qs = qs.filter(created_at__gte=date_from)
        if date_to:
            qs = qs.filter(created_at__lte=date_to)
        return qs
