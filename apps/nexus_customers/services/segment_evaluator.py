"""
SegmentEvaluator — evaluates CustomerSegment.rules_json to compute membership.

rules_json format:
{
  "operator": "AND",          // AND | OR
  "conditions": [
    {"field": "rfm_segment", "operator": "eq", "value": "AT_RISK"},
    {"field": "lifetime_value", "operator": "gte", "value": 100000},
    {"field": "last_order_at", "operator": "days_ago_lte", "value": 90},
    {"field": "source_channel", "operator": "in", "value": ["WEBSITE", "APP"]},
  ]
}

Supported fields: rfm_segment, rfm_score, lifetime_value, last_order_at,
                  first_order_at, cod_refused_count, cod_rto_count, source_channel
Supported operators: eq, neq, gt, gte, lt, lte, in, not_in, days_ago_lte, days_ago_gte
"""
import logging
from django.db.models import Q
from django.utils import timezone
from datetime import timedelta

logger = logging.getLogger(__name__)


class SegmentEvaluator:

    @classmethod
    def compute_segment(cls, segment) -> int:
        """
        Compute which customers match the segment rules_json.
        Updates CustomerSegment.member_count and last_computed_at.
        Returns count of members matching.
        """
        from apps.nexus_customers.models import Customer
        rules = segment.rules_json
        if not rules or not rules.get('conditions'):
            return 0

        try:
            q = cls._build_queryset_filter(rules)
            count = Customer.objects.filter(tenant=segment.tenant, is_deleted=False).filter(q).count()
            segment.member_count    = count
            segment.last_computed_at = timezone.now()
            segment.save(update_fields=['member_count', 'last_computed_at', 'updated_at'])
            return count
        except Exception as exc:
            logger.exception('SegmentEvaluator.compute_segment failed for %s: %s', segment.id, exc)
            return 0

    @classmethod
    def get_segment_customers(cls, segment):
        """Return queryset of customers matching segment rules."""
        from apps.nexus_customers.models import Customer
        rules = segment.rules_json
        if not rules or not rules.get('conditions'):
            return Customer.objects.none()
        try:
            q = cls._build_queryset_filter(rules)
            return Customer.objects.filter(tenant=segment.tenant, is_deleted=False).filter(q)
        except Exception as exc:
            logger.exception('SegmentEvaluator.get_segment_customers failed: %s', exc)
            return Customer.objects.none()

    @classmethod
    def _build_queryset_filter(cls, rules: dict) -> Q:
        """Translate rules_json into a Django Q object."""
        operator   = rules.get('operator', 'AND').upper()
        conditions = rules.get('conditions', [])
        q_objects  = [cls._condition_to_q(c) for c in conditions if c]
        if not q_objects:
            return Q()
        result = q_objects[0]
        for q in q_objects[1:]:
            if operator == 'OR':
                result |= q
            else:
                result &= q
        return result

    @classmethod
    def _condition_to_q(cls, cond: dict) -> Q:
        field    = cond.get('field', '')
        op       = cond.get('operator', 'eq')
        value    = cond.get('value')
        now      = timezone.now()

        FIELD_MAP = {
            'rfm_segment':       'rfm_segment',
            'rfm_score':         'rfm_score',
            'lifetime_value':    'lifetime_value',
            'last_order_at':     'last_order_at',
            'first_order_at':    'first_order_at',
            'cod_refused_count': 'cod_refused_count',
            'cod_rto_count':     'cod_rto_count',
            'source_channel':    'source_channel',
        }
        db_field = FIELD_MAP.get(field)
        if not db_field:
            return Q()

        if op == 'eq':
            return Q(**{db_field: value})
        elif op == 'neq':
            return ~Q(**{db_field: value})
        elif op == 'gt':
            return Q(**{f'{db_field}__gt': value})
        elif op == 'gte':
            return Q(**{f'{db_field}__gte': value})
        elif op == 'lt':
            return Q(**{f'{db_field}__lt': value})
        elif op == 'lte':
            return Q(**{f'{db_field}__lte': value})
        elif op == 'in':
            return Q(**{f'{db_field}__in': value if isinstance(value, list) else [value]})
        elif op == 'not_in':
            return ~Q(**{f'{db_field}__in': value if isinstance(value, list) else [value]})
        elif op == 'days_ago_lte':
            threshold = now - timedelta(days=int(value))
            return Q(**{f'{db_field}__gte': threshold})
        elif op == 'days_ago_gte':
            threshold = now - timedelta(days=int(value))
            return Q(**{f'{db_field}__lte': threshold})
        return Q()
