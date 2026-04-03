import logging
from typing import Optional

from apps.nexus_core.models import TenantSettings
from apps.nexus_logistics.models import NDR, Shipment

logger = logging.getLogger(__name__)


class NDREngineError(Exception):
    """Raised when NDR operation fails."""
    pass


class NDREngine:
    """
    Engine for managing Non-Delivery Reports (NDRs).
    Handles AI analysis and resolution workflows.
    """

    @classmethod
    def create_ndr(
        cls,
        shipment: Shipment,
        reason: str,
        reason_description: str = '',
        customer_response: str = ''
    ) -> NDR:
        """
        Create a new NDR for a failed delivery attempt.
        """
        # Get attempt number
        attempt_number = shipment.ndrs.count() + 1

        # Check max attempts
        max_attempts = shipment.carrier.ndr_max_attempts

        ndr = NDR.objects.create(
            tenant=shipment.tenant,
            shipment=shipment,
            attempt_number=attempt_number,
            reason=reason,
            reason_description=reason_description,
            customer_response=customer_response,
        )

        # Update shipment status
        shipment.status = 'NDR'
        shipment.save(update_fields=['status'])

        logger.info(f"Created NDR #{attempt_number} for shipment {shipment.awb}")

        # Trigger AI analysis
        cls.analyze_ndr.delay(str(ndr.id))

        # Auto-convert to RTO if max attempts exceeded
        if attempt_number >= max_attempts:
            cls.auto_convert_to_rto(ndr)

        return ndr

    @classmethod
    def analyze_ndr(cls, ndr_id: str) -> dict:
        """
        Analyze NDR using rule-based scoring (Zeron AI in future).
        Returns analysis results.
        """
        from apps.nexus_logistics.models import NDR

        try:
            ndr = NDR.objects.get(id=ndr_id)
        except NDR.DoesNotExist:
            logger.error(f"NDR {ndr_id} not found")
            return {}

        # Rule-based analysis (placeholder for Zeron AI)
        reason_scores = {
            'CUSTOMER_NOT_AVAILABLE': {'retry_probability': 0.7, 'recommended_action': 'REATTEMPT'},
            'CUSTOMER_REFUSED': {'retry_probability': 0.2, 'recommended_action': 'RTO'},
            'ADDRESS_INCORRECT': {'retry_probability': 0.4, 'recommended_action': 'VERIFY_ADDRESS'},
            'ADDRESS_INCOMPLETE': {'retry_probability': 0.6, 'recommended_action': 'VERIFY_ADDRESS'},
            'PHONE_NOT_REACHABLE': {'retry_probability': 0.5, 'recommended_action': 'REATTEMPT'},
            'PREMISES_CLOSED': {'retry_probability': 0.6, 'recommended_action': 'REATTEMPT'},
            'COD_AMOUNT_ISSUE': {'retry_probability': 0.8, 'recommended_action': 'REATTEMPT'},
            'CUSTOMER_WANTS_OPEN': {'retry_probability': 0.7, 'recommended_action': 'OPEN_DELIVERY'},
            'DAMAGE_IN_TRANSIT': {'retry_probability': 0.1, 'recommended_action': 'RTO'},
            'OTHER': {'retry_probability': 0.5, 'recommended_action': 'REATTEMPT'},
        }

        analysis = reason_scores.get(ndr.reason, reason_scores['OTHER'])

        # Check customer history
        customer = ndr.shipment.order.customer
        if customer and customer.cod_refused_count > 2:
            analysis['retry_probability'] -= 0.2
            analysis['flags'] = ['HIGH_REFUSAL_HISTORY']

        # Determine verdict
        if analysis['retry_probability'] >= 0.6:
            verdict = 'SCHEDULE_REATTEMPT'
            confidence = analysis['retry_probability']
        elif analysis['retry_probability'] >= 0.3:
            verdict = 'NEEDS_REVIEW'
            confidence = 0.5
        else:
            verdict = 'CONVERT_TO_RTO'
            confidence = 1 - analysis['retry_probability']

        # Update NDR with AI analysis
        ndr.ai_verdict = verdict
        ndr.ai_confidence = round(confidence, 2)
        ndr.ai_reasoning = f"Based on NDR reason '{ndr.reason}' and customer history"
        ndr.ai_recommended_action = analysis['recommended_action']
        ndr.ai_flags_json = analysis.get('flags', [])
        ndr.save(update_fields=[
            'ai_verdict', 'ai_confidence', 'ai_reasoning',
            'ai_recommended_action', 'ai_flags_json'
        ])

        # Auto-schedule reattempt if confidence is high
        if confidence >= 0.7 and verdict == 'SCHEDULE_REATTEMPT':
            cls.schedule_reattempt(ndr)

        return {
            'verdict': verdict,
            'confidence': confidence,
            'recommended_action': analysis['recommended_action'],
        }

    @classmethod
    def schedule_reattempt(cls, ndr: NDR, reattempt_date=None, timeslot='') -> bool:
        """
        Schedule a reattempt for an NDR.
        """
        from django.utils import timezone
        from datetime import timedelta

        if ndr.status not in ['OPEN', 'UNDER_REVIEW']:
            raise NDREngineError(f"Cannot schedule reattempt for NDR with status {ndr.status}")

        if not reattempt_date:
            reattempt_date = (timezone.now() + timedelta(days=1)).date()

        ndr.reattempt_date = reattempt_date
        ndr.reattempt_timeslot = timeslot
        ndr.status = 'SCHEDULED'
        ndr.save(update_fields=['reattempt_date', 'reattempt_timeslot', 'status'])

        # Update shipment for next attempt
        shipment = ndr.shipment
        shipment.status = 'PICKUP_SCHEDULED'
        shipment.save(update_fields=['status'])

        logger.info(f"Scheduled reattempt for NDR {ndr.id} on {reattempt_date}")
        return True

    @classmethod
    def convert_to_rto(cls, ndr: NDR, operator=None) -> bool:
        """
        Convert NDR to RTO (Return to Origin).
        """
        if ndr.status in ['CONVERTED', 'RESOLVED']:
            raise NDREngineError(f"NDR already {ndr.status}")

        ndr.status = 'CONVERTED'
        ndr.operator_action = 'CONVERT_TO_RTO'
        if operator:
            ndr.resolved_by = operator
        ndr.save(update_fields=['status', 'operator_action', 'resolved_by'])

        # Update shipment status
        shipment = ndr.shipment
        shipment.status = 'RTO_INITIATED'
        shipment.save(update_fields=['status'])

        # Trigger order status change
        shipment.order.transition_to(
            'RTO_INITIATED',
            automation_trigger='ndr_convert_to_rto'
        )

        logger.info(f"Converted NDR {ndr.id} to RTO")
        return True

    @classmethod
    def auto_convert_to_rto(cls, ndr: NDR) -> bool:
        """
        Automatically convert to RTO after max attempts.
        """
        ndr.status = 'CONVERTED'
        ndr.operator_action = 'AUTO_CONVERT_MAX_ATTEMPTS'
        ndr.save(update_fields=['status', 'operator_action'])

        shipment = ndr.shipment
        shipment.status = 'RTO_INITIATED'
        shipment.save(update_fields=['status'])

        shipment.order.transition_to(
            'RTO_INITIATED',
            automation_trigger='ndr_max_attempts_auto'
        )

        logger.warning(f"Auto-converted NDR {ndr.id} to RTO (max attempts)")
        return True

    @classmethod
    def resolve_ndr(cls, ndr: NDR, operator=None, notes='') -> bool:
        """
        Mark NDR as resolved (delivery successful after NDR).
        """
        ndr.status = 'RESOLVED'
        ndr.operator_action = 'RESOLVED_DELIVERED'
        ndr.operator_notes = notes
        if operator:
            ndr.resolved_by = operator
        ndr.save(update_fields=['status', 'operator_action', 'operator_notes', 'resolved_by'])

        logger.info(f"Resolved NDR {ndr.id}")
        return True

    @classmethod
    def get_ndr_stats(cls, tenant) -> dict:
        """
        Get NDR statistics for a tenant.
        """
        ndrs = NDR.objects.filter(tenant=tenant)

        return {
            'total_ndrs': ndrs.count(),
            'open_ndrs': ndrs.filter(status__in=['OPEN', 'UNDER_REVIEW']).count(),
            'scheduled_reattempts': ndrs.filter(status='SCHEDULED').count(),
            'converted_to_rto': ndrs.filter(status='CONVERTED').count(),
            'resolved': ndrs.filter(status='RESOLVED').count(),
            'by_reason': {
                reason: ndrs.filter(reason=reason).count()
                for reason, _ in NDR.REASON_CHOICES
            },
        }
