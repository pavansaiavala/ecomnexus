"""
Condition Evaluator for WorkflowRule.

Evaluates a list of condition objects against an event payload.

Condition object schema:
    {
        "field": "grand_total_paise",
        "operator": "greater_than",
        "value": 50000
    }

Supported operators:
    equals, not_equals, greater_than, less_than,
    greater_than_or_equal, less_than_or_equal,
    contains, in_list, not_in_list, is_null, not_null

Field path supports dot-notation for nested dicts.
"""

import logging
from typing import Any

logger = logging.getLogger(__name__)


class ConditionEvaluator:
    """
    Pure functions — no instance state. All methods are @staticmethod.
    """

    SUPPORTED_OPERATORS = {
        'equals', 'not_equals',
        'greater_than', 'less_than',
        'greater_than_or_equal', 'less_than_or_equal',
        'contains', 'in_list', 'not_in_list',
        'is_null', 'not_null',
    }

    @classmethod
    def evaluate(cls, conditions: list, condition_logic: str, payload: dict) -> bool:
        """
        Evaluate a list of conditions against a payload.

        Returns True if conditions pass, False otherwise.
        An empty conditions list always returns True (unconditional rule).
        """
        if not conditions:
            return True

        results = []
        for condition in conditions:
            try:
                result = cls._evaluate_single(condition, payload)
                results.append(result)
            except Exception:
                logger.exception(
                    'Condition evaluation error: condition=%s payload_keys=%s',
                    condition, list(payload.keys()),
                )
                results.append(False)

        if condition_logic == 'OR':
            return any(results)
        return all(results)     # AND (default)

    @classmethod
    def _evaluate_single(cls, condition: dict, payload: dict) -> bool:
        """Evaluate a single condition dict against the payload."""
        field = condition.get('field', '')
        operator = condition.get('operator', '')
        expected = condition.get('value')

        if operator not in cls.SUPPORTED_OPERATORS:
            logger.warning('Unknown operator: %s', operator)
            return False

        actual = cls._get_field(payload, field)

        return cls._apply_operator(operator, actual, expected)

    @staticmethod
    def _get_field(payload: dict, field_path: str) -> Any:
        """Extract a value from a nested dict using dot notation."""
        parts = field_path.split('.')
        current = payload
        for part in parts:
            if not isinstance(current, dict):
                return None
            current = current.get(part)
            if current is None:
                return None
        return current

    @staticmethod
    def _apply_operator(operator: str, actual: Any, expected: Any) -> bool:
        """Apply a single comparison operator."""
        if operator == 'is_null':
            return actual is None
        if operator == 'not_null':
            return actual is not None

        if actual is None:
            return False

        try:
            if operator == 'equals':
                return str(actual) == str(expected)
            elif operator == 'not_equals':
                return str(actual) != str(expected)
            elif operator == 'greater_than':
                return float(actual) > float(expected)
            elif operator == 'less_than':
                return float(actual) < float(expected)
            elif operator == 'greater_than_or_equal':
                return float(actual) >= float(expected)
            elif operator == 'less_than_or_equal':
                return float(actual) <= float(expected)
            elif operator == 'contains':
                if isinstance(actual, list):
                    return expected in actual
                return str(expected).lower() in str(actual).lower()
            elif operator == 'in_list':
                if not isinstance(expected, list):
                    expected = [expected]
                return str(actual) in [str(v) for v in expected]
            elif operator == 'not_in_list':
                if not isinstance(expected, list):
                    expected = [expected]
                return str(actual) not in [str(v) for v in expected]
        except (TypeError, ValueError) as e:
            logger.debug('Operator %s failed: actual=%s expected=%s error=%s',
                         operator, actual, expected, e)
            return False

        return False
