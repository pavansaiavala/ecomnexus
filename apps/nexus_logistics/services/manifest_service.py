import logging
from datetime import datetime, timedelta

from apps.nexus_logistics.models import Manifest, Shipment

logger = logging.getLogger(__name__)


class ManifestServiceError(Exception):
    """Raised when manifest operation fails."""
    pass


class ManifestService:
    """
    Service for managing carrier manifests.
    """

    @classmethod
    def create_manifest(
        cls,
        tenant,
        carrier,
        shipment_ids: list,
        pickup_date=None,
        pickup_address=None,
        created_by=None
    ) -> Manifest:
        """
        Create a new manifest for shipments.
        """
        from django.utils import timezone

        # Validate shipments
        shipments = Shipment.objects.filter(
            id__in=shipment_ids,
            tenant=tenant,
            carrier=carrier,
            status__in=['LABEL_GENERATED', 'PICKUP_SCHEDULED']
        )

        if not shipments.exists():
            raise ManifestServiceError("No valid shipments found for manifest")

        # Generate manifest number
        manifest_number = cls._generate_manifest_number(tenant, carrier)

        # Create manifest
        manifest = Manifest.objects.create(
            tenant=tenant,
            carrier=carrier,
            manifest_number=manifest_number,
            pickup_date=pickup_date or (timezone.now().date() + timedelta(days=1)),
            pickup_address=pickup_address,
            initiated_by=created_by,
        )

        # Add shipments
        manifest.shipments.set(shipments)
        manifest.update_counts()

        # Update shipment statuses
        shipments.update(status='PICKUP_SCHEDULED')

        logger.info(
            f"Created manifest {manifest_number} with {manifest.shipment_count} shipments"
        )

        return manifest

    @classmethod
    def _generate_manifest_number(cls, tenant, carrier) -> str:
        """Generate unique manifest number."""
        from datetime import date
        today = date.today()
        count = Manifest.objects.filter(
            tenant=tenant,
            created_at__date=today
        ).count() + 1
        return f"MF-{carrier.code[:3]}-{today.strftime('%Y%m%d')}-{count:04d}"

    @classmethod
    def add_shipment_to_manifest(cls, manifest: Manifest, shipment: Shipment) -> bool:
        """
        Add a shipment to an existing manifest.
        """
        if manifest.status != 'OPEN':
            raise ManifestServiceError("Cannot add shipments to closed manifest")

        if shipment.tenant != manifest.tenant:
            raise ManifestServiceError("Shipment belongs to different tenant")

        if shipment.carrier != manifest.carrier:
            raise ManifestServiceError("Shipment uses different carrier")

        manifest.shipments.add(shipment)
        manifest.update_counts()

        shipment.status = 'PICKUP_SCHEDULED'
        shipment.save(update_fields=['status'])

        return True

    @classmethod
    def remove_shipment_from_manifest(cls, manifest: Manifest, shipment: Shipment) -> bool:
        """
        Remove a shipment from a manifest.
        """
        if manifest.status != 'OPEN':
            raise ManifestServiceError("Cannot remove shipments from closed manifest")

        manifest.shipments.remove(shipment)
        manifest.update_counts()

        shipment.status = 'LABEL_GENERATED'
        shipment.save(update_fields=['status'])

        return True

    @classmethod
    def close_manifest(cls, manifest: Manifest, closed_by=None) -> bool:
        """
        Close manifest for pickup.
        """
        if manifest.status not in ['OPEN', 'PRINTED']:
            raise ManifestServiceError(f"Cannot close manifest with status {manifest.status}")

        manifest.status = 'CLOSED'
        manifest.closed_at = datetime.now()
        manifest.save(update_fields=['status', 'closed_at'])

        logger.info(f"Closed manifest {manifest.manifest_number}")
        return True

    @classmethod
    def mark_picked_up(cls, manifest: Manifest, pickup_reference: str = '') -> bool:
        """
        Mark manifest as picked up by carrier.
        """
        if manifest.status != 'CLOSED':
            raise ManifestServiceError("Manifest must be closed before pickup")

        manifest.status = 'PICKED_UP'
        manifest.picked_up_at = datetime.now()
        manifest.pickup_reference = pickup_reference
        manifest.save(update_fields=['status', 'picked_up_at', 'pickup_reference'])

        # Update all shipments
        manifest.shipments.update(status='PICKED_UP')

        logger.info(f"Manifest {manifest.manifest_number} picked up")
        return True

    @classmethod
    def get_manifest_data(cls, manifest: Manifest) -> dict:
        """
        Get manifest data for PDF generation.
        """
        shipments_data = []
        for shipment in manifest.shipments.select_related('order').all():
            shipments_data.append({
                'awb': shipment.awb,
                'order_number': shipment.order.order_number,
                'weight_g': shipment.weight_declared_g,
                'cod_amount': shipment.order.grand_total_paise / 100 if shipment.order.is_cod else 0,
                'destination': shipment.order.shipping_address.get('city', ''),
            })

        return {
            'manifest_number': manifest.manifest_number,
            'carrier_name': manifest.carrier.display_name or manifest.carrier.name,
            'pickup_date': manifest.pickup_date.isoformat() if manifest.pickup_date else '',
            'shipment_count': manifest.shipment_count,
            'total_weight_g': manifest.total_weight_declared_g,
            'total_cod': sum(s['cod_amount'] for s in shipments_data),
            'shipments': shipments_data,
        }
