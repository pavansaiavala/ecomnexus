import logging
from typing import Optional

from apps.nexus_logistics.models import Carrier, Shipment
from apps.nexus_logistics.services.carrier_api import (
    DelhiveryAdapter,
    EkartAdapter,
    ShiprocketAdapter,
)

logger = logging.getLogger(__name__)


class LabelServiceError(Exception):
    """Raised when label generation fails."""
    pass


class LabelService:
    """
    Service for generating shipping labels.
    Dispatches to appropriate carrier adapter.
    """

    ADAPTER_MAP = {
        'SHIPROCKET': ShiprocketAdapter,
        'DELHIVERY': DelhiveryAdapter,
        'EKART': EkartAdapter,
    }

    @classmethod
    def generate_label(cls, shipment: Shipment) -> dict:
        """
        Generate shipping label for a shipment.
        Creates AWB with carrier and returns label data.
        """
        carrier = shipment.carrier
        adapter_class = cls.ADAPTER_MAP.get(carrier.code)

        if not adapter_class:
            raise LabelServiceError(f"No adapter for carrier: {carrier.code}")

        adapter = adapter_class(carrier)

        try:
            result = adapter.generate_awb(shipment)

            # Update shipment with AWB data
            shipment.awb = result['awb']
            shipment.label_url = result.get('label_url', '')
            shipment.carrier_response_json = result.get('response_data', {})
            shipment.status = 'LABEL_GENERATED'
            shipment.save(update_fields=[
                'awb', 'label_url', 'carrier_response_json',
                'status', 'label_generated_at'
            ])

            logger.info(f"Generated AWB {shipment.awb} for shipment {shipment.id}")

            return {
                'success': True,
                'awb': shipment.awb,
                'label_url': shipment.label_url,
                'shipment_id': str(shipment.id),
            }

        except Exception as e:
            logger.exception(f"Failed to generate label for shipment {shipment.id}: {e}")
            raise LabelServiceError(f"Label generation failed: {str(e)}")

    @classmethod
    def cancel_shipment(cls, shipment: Shipment) -> bool:
        """
        Cancel a shipment with the carrier.
        """
        if not shipment.awb:
            logger.warning(f"Shipment {shipment.id} has no AWB to cancel")
            return False

        carrier = shipment.carrier
        adapter_class = cls.ADAPTER_MAP.get(carrier.code)

        if not adapter_class:
            logger.error(f"No adapter for carrier: {carrier.code}")
            return False

        adapter = adapter_class(carrier)

        try:
            success = adapter.cancel_shipment(shipment.awb)
            if success:
                shipment.status = 'CANCELLED'
                shipment.save(update_fields=['status'])
                logger.info(f"Cancelled shipment {shipment.awb}")
            return success
        except Exception as e:
            logger.exception(f"Failed to cancel shipment {shipment.awb}: {e}")
            return False

    @classmethod
    def get_adapter(cls, carrier_code: str):
        """Get adapter class for carrier code."""
        return cls.ADAPTER_MAP.get(carrier_code)
