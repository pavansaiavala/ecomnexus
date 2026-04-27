"""
DSAR + Consent REST endpoints.

Routes:
  POST /api/compliance/dsar/export/  — initiate export (returns JSON)
  POST /api/compliance/dsar/erase/   — initiate erasure
  POST /api/compliance/consent/      — record consent event
  GET  /api/compliance/consent/      — fetch current consent state for subject
"""
from __future__ import annotations

import logging

from rest_framework import status as http_status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.nexus_core.permissions import IsNexusAuthenticated, IsSettingsAdmin

logger = logging.getLogger(__name__)


class DSARExportView(APIView):
    """
    POST /api/compliance/dsar/export/
    Body: {customer_id: UUID}
    Returns: full JSON bundle of the customer's data across every app.
    Requires Settings Admin role or higher (only ops can initiate on
    a customer's behalf).
    """
    permission_classes = [IsSettingsAdmin]

    def post(self, request):
        from .dsar import export_customer_data

        customer_id = request.data.get('customer_id')
        if not customer_id:
            return Response(
                {'error': {'code': 'CUSTOMER_ID_REQUIRED', 'message': 'customer_id is required'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )
        try:
            bundle = export_customer_data(
                tenant=request.nexus_tenant,
                customer_id=str(customer_id),
            )
        except Exception as exc:
            logger.exception('DSAR export failed')
            return Response(
                {'error': {'code': 'DSAR_EXPORT_ERROR', 'message': str(exc)[:500]}},
                status=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        if bundle.get('customer') is None:
            return Response(
                {'error': {'code': 'CUSTOMER_NOT_FOUND', 'message': 'Customer not found on this tenant'}},
                status=http_status.HTTP_404_NOT_FOUND,
            )
        return Response(bundle, status=http_status.HTTP_200_OK)


class DSAREraseView(APIView):
    """
    POST /api/compliance/dsar/erase/
    Body: {customer_id: UUID, reason?: str}
    Returns: summary dict. Anonymises PII while preserving ledgers.
    Requires Settings Admin role. Audit-logs via ConsentRecord.
    """
    permission_classes = [IsSettingsAdmin]

    def post(self, request):
        from .dsar import erase_customer

        customer_id = request.data.get('customer_id')
        reason = (request.data.get('reason') or '')[:500]
        if not customer_id:
            return Response(
                {'error': {'code': 'CUSTOMER_ID_REQUIRED', 'message': 'customer_id is required'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )
        try:
            summary = erase_customer(
                tenant=request.nexus_tenant,
                customer_id=str(customer_id),
                actor=request.user,
                reason=reason,
            )
        except Exception as exc:
            logger.exception('DSAR erasure failed')
            return Response(
                {'error': {'code': 'DSAR_ERASE_ERROR', 'message': str(exc)[:500]}},
                status=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        st = summary.get('status')
        code = http_status.HTTP_200_OK if st == 'erased' else (
            http_status.HTTP_404_NOT_FOUND if st == 'not_found' else http_status.HTTP_409_CONFLICT
        )
        return Response(summary, status=code)


class ToSAcceptanceView(APIView):
    """
    POST /api/compliance/tos/accept/
      Body: {document_type: 'TOS'|'PRIVACY'|'DPA'|'COOKIE', version: str}
      → Records that the authenticated user has accepted this document version.

    GET /api/compliance/tos/status/?document_type=TOS
      → {current_version, accepted_version, needs_acceptance: bool}
    """
    permission_classes = [IsNexusAuthenticated]

    def post(self, request):
        from apps.nexus_core.models import ToSAcceptance
        data = request.data
        doc_type = (data.get('document_type') or '').upper()
        version = (data.get('version') or '').strip()
        if doc_type not in ('TOS', 'PRIVACY', 'DPA', 'COOKIE'):
            return Response(
                {'error': {'code': 'INVALID_DOCUMENT', 'message': 'document_type must be TOS/PRIVACY/DPA/COOKIE'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )
        if not version:
            return Response(
                {'error': {'code': 'VERSION_REQUIRED', 'message': 'version is required'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )
        if not request.nexus_tenant:
            return Response(
                {'error': {'code': 'TENANT_NOT_FOUND', 'message': 'Tenant not resolved. Please re-login.'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )

        ip = (request.META.get('HTTP_X_FORWARDED_FOR') or request.META.get('REMOTE_ADDR', ''))[:64]
        ua = request.headers.get('User-Agent', '')[:500]

        row, created = ToSAcceptance.objects.get_or_create(
            tenant=request.nexus_tenant,
            user=request.user,
            document_type=doc_type,
            version=version,
            defaults={'ip': ip, 'user_agent': ua},
        )
        return Response({
            'id': str(row.pk),
            'document_type': row.document_type,
            'version': row.version,
            'created': created,
            'accepted_at': row.created_at.isoformat(),
        }, status=http_status.HTTP_201_CREATED if created else http_status.HTTP_200_OK)

    def get(self, request):
        from apps.nexus_core.models import TenantSettings, ToSAcceptance
        doc_type = (request.query_params.get('document_type') or '').upper()
        if doc_type not in ('TOS', 'PRIVACY', 'DPA', 'COOKIE'):
            return Response(
                {'error': {'code': 'INVALID_DOCUMENT', 'message': 'document_type required (TOS/PRIVACY/DPA/COOKIE)'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )
        if not request.nexus_tenant:
            return Response(
                {'error': {'code': 'TENANT_NOT_FOUND', 'message': 'Tenant not resolved. Please re-login.'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )
        try:
            current_version = TenantSettings.get(
                request.nexus_tenant, f'tos:{doc_type.lower()}:version', '1.0',
            )
        except Exception as exc:
            logger.warning('TenantSettings.get failed for tos version: %s', exc)
            current_version = '1.0'

        try:
            latest_acceptance = ToSAcceptance.objects.filter(
                tenant=request.nexus_tenant,
                user=request.user,
                document_type=doc_type,
            ).order_by('-created_at').first()
        except Exception as exc:
            logger.warning('ToSAcceptance query failed: %s', exc)
            latest_acceptance = None

        accepted_version = latest_acceptance.version if latest_acceptance else ''
        return Response({
            'document_type': doc_type,
            'current_version': current_version,
            'accepted_version': accepted_version,
            'needs_acceptance': accepted_version != current_version,
            'accepted_at': latest_acceptance.created_at.isoformat() if latest_acceptance else None,
        })


class ConsentView(APIView):
    """
    POST /api/compliance/consent/
      Body: {subject_type, subject_id, purpose, action: 'GRANTED'|'REVOKED',
             version?, metadata?}

    GET /api/compliance/consent/?subject_type=customer&subject_id=…&purpose=marketing
      → {current_action: 'GRANTED'|'REVOKED'|''}
    """
    permission_classes = [IsNexusAuthenticated]

    def post(self, request):
        from .consent import record_consent
        data = request.data
        required = ['subject_type', 'subject_id', 'purpose', 'action']
        missing = [k for k in required if not data.get(k)]
        if missing:
            return Response(
                {'error': {'code': 'MISSING_FIELDS', 'message': f'Missing: {missing}'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )
        if data.get('action') not in ('GRANTED', 'REVOKED'):
            return Response(
                {'error': {'code': 'INVALID_ACTION', 'message': "action must be GRANTED or REVOKED"}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )
        ip = (request.META.get('HTTP_X_FORWARDED_FOR') or request.META.get('REMOTE_ADDR', ''))[:64]
        ua = request.headers.get('User-Agent', '')[:500]
        record = record_consent(
            tenant=request.nexus_tenant,
            subject_type=data['subject_type'],
            subject_id=data['subject_id'],
            purpose=data['purpose'],
            action=data['action'],
            ip=ip,
            user_agent=ua,
            version=data.get('version', ''),
            metadata=data.get('metadata') or {},
        )
        return Response({
            'id': str(record.pk),
            'subject_type': record.subject_type,
            'subject_id': record.subject_id,
            'purpose': record.purpose,
            'action': record.action,
            'created_at': record.created_at.isoformat(),
        }, status=http_status.HTTP_201_CREATED)

    def get(self, request):
        from .consent import current_consent
        params = request.query_params
        required = ['subject_type', 'subject_id', 'purpose']
        missing = [k for k in required if not params.get(k)]
        if missing:
            return Response(
                {'error': {'code': 'MISSING_FIELDS', 'message': f'Missing: {missing}'}},
                status=http_status.HTTP_400_BAD_REQUEST,
            )
        action = current_consent(
            tenant=request.nexus_tenant,
            subject_type=params['subject_type'],
            subject_id=params['subject_id'],
            purpose=params['purpose'],
        )
        return Response({'current_action': action})
