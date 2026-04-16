"""
PickScanService — barcode scanning, weight verification, and label printing.

Phase 6 — Pick Scanning:
1. Scan barcode to mark item as picked.
2. Detect short picks (qty_required ≠ qty_picked).
3. Verify weight on scale (expected_weight ± tolerance).
4. Print label if weight check passes.
5. Track scan errors and audit trail.
"""

import logging

from django.utils import timezone

logger = logging.getLogger(__name__)


class PickScanService:

    WEIGHT_TOLERANCE_G = 50  # ±50g tolerance for weight checks

    @classmethod
    def scan_item(
        cls,
        pick_task,
        sku: str,
        barcode: str,
        qty_picked: int = 1,
        scanned_by=None,
    ) -> dict:
        """
        Record a barcode scan into a PickTask.
        Returns {success, message, is_complete, short_picks}.
        """
        from apps.nexus_wms.models import PickTask

        # Find item in pick_list
        pick_list = pick_task.pick_list or []
        item_found = False
        for item in pick_list:
            if item.get('sku_id') == sku or item.get('sku') == sku:
                item_found = True
                item['qty_picked'] = item.get('qty_picked', 0) + qty_picked
                item['scanned_barcode'] = barcode
                item['status'] = 'SCANNED'
                item['scanned_at'] = timezone.now().isoformat()
                break

        if not item_found:
            # Unknown SKU — scan error
            pick_task.scan_errors += 1
            pick_task.save(update_fields=['scan_errors', 'updated_at'])
            logger.warning(
                'PickScanService: unknown SKU %s in pick_task %s', sku, pick_task.id
            )
            return {
                'success': False,
                'message': f'SKU {sku} not in pick list.',
                'is_complete': False,
                'scan_error': True,
            }

        # Update pick_task
        pick_task.pick_list = pick_list
        pick_task.items_picked = sum(
            item.get('qty_picked', 0) for item in pick_list
        )
        pick_task.save(update_fields=['pick_list', 'items_picked', 'updated_at'])

        # Check for completion
        is_complete = cls._check_pick_complete(pick_task)
        short_picks = cls._detect_short_picks(pick_task)

        return {
            'success': True,
            'message': f'{qty_picked} unit(s) of {sku} scanned.',
            'is_complete': is_complete,
            'short_picks': short_picks,
        }

    @classmethod
    def verify_weight(
        cls,
        pick_task,
        weight_actual_g: int,
        weight_expected_g: int,
    ) -> dict:
        """
        Verify actual weight against expected weight (±TOLERANCE_G).
        Returns {passed, variance_g, message}.
        """
        variance = abs(weight_actual_g - weight_expected_g)
        passed = variance <= cls.WEIGHT_TOLERANCE_G

        pick_task.weight_actual_g = weight_actual_g
        pick_task.weight_expected_g = weight_expected_g
        pick_task.weight_check_passed = passed
        pick_task.save(update_fields=[
            'weight_actual_g', 'weight_expected_g', 'weight_check_passed', 'updated_at'
        ])

        status_str = 'PASS' if passed else 'FAIL'
        logger.info(
            'PickScanService: weight check %s for task %s (expected=%dg, actual=%dg, variance=%dg)',
            status_str, pick_task.id, weight_expected_g, weight_actual_g, variance,
        )

        return {
            'passed': passed,
            'variance_g': variance,
            'message': (
                f'Weight check {status_str}: {weight_actual_g}g vs {weight_expected_g}g '
                f'(variance {variance}g, tolerance ±{cls.WEIGHT_TOLERANCE_G}g)'
            ),
        }

    @classmethod
    def mark_label_printed(cls, pick_task) -> None:
        """Mark shipping label as printed."""
        pick_task.label_printed = True
        pick_task.save(update_fields=['label_printed', 'updated_at'])
        logger.debug('PickScanService: label printed for task %s', pick_task.id)

    @classmethod
    def _check_pick_complete(cls, pick_task) -> bool:
        """
        Check if all items in pick_list have been picked (qty_picked >= qty_required).
        """
        for item in pick_task.pick_list or []:
            qty_required = item.get('qty_required', 0)
            qty_picked = item.get('qty_picked', 0)
            if qty_picked < qty_required:
                return False
        return True

    @classmethod
    def _detect_short_picks(cls, pick_task) -> list:
        """
        Detect items with qty_picked < qty_required.
        Returns list of {sku, qty_required, qty_picked, short_qty}.
        """
        short_picks = []
        for item in pick_task.pick_list or []:
            qty_required = item.get('qty_required', 0)
            qty_picked = item.get('qty_picked', 0)
            if qty_picked < qty_required:
                short_picks.append({
                    'sku': item.get('sku'),
                    'qty_required': qty_required,
                    'qty_picked': qty_picked,
                    'short_qty': qty_required - qty_picked,
                })

        pick_task.short_picks = short_picks
        pick_task.save(update_fields=['short_picks', 'updated_at'])

        return short_picks

    @classmethod
    def get_pick_status_summary(cls, pick_task) -> dict:
        """Get current pick task status for UI display."""
        short = cls._detect_short_picks(pick_task)
        is_complete = cls._check_pick_complete(pick_task)

        return {
            'task_id': str(pick_task.id),
            'order_id': str(pick_task.order_id),
            'items_picked': pick_task.items_picked,
            'total_items': pick_task.total_items,
            'status': pick_task.status,
            'is_complete': is_complete,
            'short_picks': short,
            'scan_errors': pick_task.scan_errors,
            'weight_check': {
                'expected_g': pick_task.weight_expected_g,
                'actual_g': pick_task.weight_actual_g,
                'passed': pick_task.weight_check_passed,
            },
            'label_printed': pick_task.label_printed,
        }
