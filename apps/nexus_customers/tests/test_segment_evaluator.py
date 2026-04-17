import pytest
from apps.nexus_customers.models import Customer, CustomerSegment
from apps.nexus_customers.services.segment_evaluator import SegmentEvaluator


@pytest.fixture
def champion_customer(public_tenant):
    return Customer.objects.create(
        tenant=public_tenant, phone='9000000010', name='Champion',
        rfm_segment='CHAMPION', rfm_score=95, lifetime_value=1000000,
    )


@pytest.fixture
def at_risk_customer(public_tenant):
    return Customer.objects.create(
        tenant=public_tenant, phone='9000000011', name='At Risk',
        rfm_segment='AT_RISK', rfm_score=30, lifetime_value=50000,
    )


class TestSegmentEvaluatorQBuilder:

    def test_eq_operator_matches(self, public_tenant, champion_customer):
        segment = CustomerSegment.objects.create(
            tenant=public_tenant, name='Champions',
            rules_json={'operator': 'AND', 'conditions': [
                {'field': 'rfm_segment', 'operator': 'eq', 'value': 'CHAMPION'}
            ]}
        )
        customers = SegmentEvaluator.get_segment_customers(segment)
        assert champion_customer in customers

    def test_eq_operator_excludes_non_match(self, public_tenant, at_risk_customer):
        segment = CustomerSegment.objects.create(
            tenant=public_tenant, name='Champions2',
            rules_json={'operator': 'AND', 'conditions': [
                {'field': 'rfm_segment', 'operator': 'eq', 'value': 'CHAMPION'}
            ]}
        )
        customers = SegmentEvaluator.get_segment_customers(segment)
        assert at_risk_customer not in customers

    def test_gte_operator(self, public_tenant, champion_customer, at_risk_customer):
        segment = CustomerSegment.objects.create(
            tenant=public_tenant, name='High LTV',
            rules_json={'operator': 'AND', 'conditions': [
                {'field': 'lifetime_value', 'operator': 'gte', 'value': 500000}
            ]}
        )
        customers = list(SegmentEvaluator.get_segment_customers(segment))
        assert champion_customer in customers
        assert at_risk_customer not in customers

    def test_in_operator(self, public_tenant, champion_customer, at_risk_customer):
        segment = CustomerSegment.objects.create(
            tenant=public_tenant, name='Engaged',
            rules_json={'operator': 'AND', 'conditions': [
                {'field': 'rfm_segment', 'operator': 'in', 'value': ['CHAMPION', 'LOYAL']}
            ]}
        )
        customers = list(SegmentEvaluator.get_segment_customers(segment))
        assert champion_customer in customers
        assert at_risk_customer not in customers

    def test_or_operator_returns_union(self, public_tenant, champion_customer, at_risk_customer):
        segment = CustomerSegment.objects.create(
            tenant=public_tenant, name='All Active',
            rules_json={'operator': 'OR', 'conditions': [
                {'field': 'rfm_segment', 'operator': 'eq', 'value': 'CHAMPION'},
                {'field': 'rfm_segment', 'operator': 'eq', 'value': 'AT_RISK'},
            ]}
        )
        customers = list(SegmentEvaluator.get_segment_customers(segment))
        assert champion_customer in customers
        assert at_risk_customer in customers

    def test_compute_segment_updates_member_count(self, public_tenant, champion_customer):
        segment = CustomerSegment.objects.create(
            tenant=public_tenant, name='ComputeTest',
            rules_json={'operator': 'AND', 'conditions': [
                {'field': 'rfm_segment', 'operator': 'eq', 'value': 'CHAMPION'}
            ]}
        )
        count = SegmentEvaluator.compute_segment(segment)
        segment.refresh_from_db()
        assert segment.member_count == count
        assert segment.last_computed_at is not None

    def test_empty_rules_returns_empty_queryset(self, public_tenant):
        segment = CustomerSegment.objects.create(
            tenant=public_tenant, name='Empty', rules_json={}
        )
        customers = SegmentEvaluator.get_segment_customers(segment)
        assert customers.count() == 0
