import pytest
from apps.nexus_custom_products.models import ProductionJob, PrintVendor
from apps.nexus_custom_products.services.production_service import ProductionService, VALID_TRANSITIONS


class TestProductionServiceStateMachine:

    @pytest.fixture
    def job(self, public_tenant):
        vendor = PrintVendor.objects.create(
            tenant=public_tenant, name='Printful Test',
            api_type='PRINTFUL', turnaround_days=5,
        )
        return ProductionJob.objects.create(
            tenant=public_tenant,
            order_line_item_id=__import__('uuid').uuid4(),
            status='QUEUED',
            vendor=vendor,
        )

    def test_valid_transition_queued_to_design_approval(self, job):
        result = ProductionService.advance(job, 'DESIGN_APPROVAL')
        job.refresh_from_db()
        assert result is True
        assert job.status == 'DESIGN_APPROVAL'

    def test_valid_transition_in_production_sets_started_at(self, job):
        job.status = 'DESIGN_APPROVAL'
        job.save()
        ProductionService.advance(job, 'IN_PRODUCTION')
        job.refresh_from_db()
        assert job.status == 'IN_PRODUCTION'
        assert job.started_at is not None

    def test_valid_transition_dispatched_sets_completed_at(self, job):
        job.status = 'READY'
        job.save()
        ProductionService.advance(job, 'DISPATCHED')
        job.refresh_from_db()
        assert job.status == 'DISPATCHED'
        assert job.completed_at is not None

    def test_invalid_transition_raises_value_error(self, job):
        with pytest.raises(ValueError, match='Invalid transition'):
            ProductionService.advance(job, 'QC')  # QUEUED → QC is invalid

    def test_all_transitions_in_valid_map(self):
        statuses = list(VALID_TRANSITIONS.keys()) + list(VALID_TRANSITIONS.values())
        for status in statuses:
            assert isinstance(status, str)
            assert len(status) > 0
