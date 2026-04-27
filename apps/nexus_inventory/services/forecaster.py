"""
Demand forecasting engine.
Algorithms: Simple Moving Average (SMA), Exponential Weighted Mean (EWM), Linear Trend.
Auto-selects best model based on data variance.
"""
from __future__ import annotations

import logging
import math
from datetime import timedelta
from typing import Optional

logger = logging.getLogger(__name__)

REORDER_LEAD_DAYS = 7  # days to reorder stock


def _sma(values: list[float], window: int = 4) -> float:
    if not values:
        return 0.0
    tail = values[-window:] if len(values) >= window else values
    return sum(tail) / len(tail)


def _ewm(values: list[float], alpha: float = 0.3) -> float:
    if not values:
        return 0.0
    result = values[0]
    for v in values[1:]:
        result = alpha * v + (1 - alpha) * result
    return result


def _linear_trend(values: list[float]) -> float:
    n = len(values)
    if n < 2:
        return values[0] if values else 0.0
    x_mean = (n - 1) / 2
    y_mean = sum(values) / n
    numerator = sum((i - x_mean) * (v - y_mean) for i, v in enumerate(values))
    denominator = sum((i - x_mean) ** 2 for i in range(n))
    if denominator == 0:
        return y_mean
    slope = numerator / denominator
    return y_mean + slope * (n - x_mean)


def _coefficient_of_variation(values: list[float]) -> float:
    if not values or sum(values) == 0:
        return 0.0
    mean = sum(values) / len(values)
    if mean == 0:
        return 0.0
    variance = sum((v - mean) ** 2 for v in values) / len(values)
    return math.sqrt(variance) / mean


def select_model(values: list[float]) -> str:
    if len(values) < 4:
        return 'SMA'
    cv = _coefficient_of_variation(values)
    if cv > 0.5:
        return 'EWM'  # high variance -> exponential smoothing
    # Check for trend
    mid = len(values) // 2
    first_half = sum(values[:mid]) / max(mid, 1)
    second_half = sum(values[mid:]) / max(len(values) - mid, 1)
    if first_half > 0 and abs(second_half - first_half) / first_half > 0.2:
        return 'TREND'
    return 'SMA'


def forecast(
    weekly_sales: list[float],
    stock_on_hand: int = 0,
    safety_stock: int = 0,
) -> dict:
    """
    Given a list of past weekly sales quantities (oldest first),
    returns forecast for the next week.
    """
    if not weekly_sales:
        return {
            'predicted_qty': 0,
            'lower_bound': 0,
            'upper_bound': 0,
            'confidence': 0.5,
            'model_used': 'SMA',
            'reorder_suggested': False,
            'reorder_qty': 0,
        }

    model = select_model(weekly_sales)

    if model == 'SMA':
        predicted = _sma(weekly_sales)
    elif model == 'EWM':
        predicted = _ewm(weekly_sales)
    else:
        predicted = _linear_trend(weekly_sales)

    predicted = max(0.0, predicted)

    # Confidence interval (+/- 1 std dev)
    mean = sum(weekly_sales) / len(weekly_sales)
    variance = sum((v - mean) ** 2 for v in weekly_sales) / max(len(weekly_sales), 1)
    std = math.sqrt(variance)
    lower = max(0.0, predicted - std)
    upper = predicted + std

    # Reorder logic
    weekly_demand = predicted
    reorder_point = weekly_demand * (REORDER_LEAD_DAYS / 7) + safety_stock
    reorder_suggested = stock_on_hand < reorder_point
    reorder_qty = max(0, int(math.ceil(reorder_point - stock_on_hand + weekly_demand)))

    return {
        'predicted_qty': max(0, int(round(predicted))),
        'lower_bound': max(0, int(round(lower))),
        'upper_bound': int(round(upper)),
        'confidence': max(0.5, 1.0 - min(1.0, _coefficient_of_variation(weekly_sales))),
        'model_used': model,
        'reorder_suggested': reorder_suggested,
        'reorder_qty': reorder_qty if reorder_suggested else 0,
    }


def get_weekly_sales(tenant_id, variant_id, weeks: int = 12) -> list[float]:
    """Fetch past N weeks of sales from OrderLineItem."""
    from django.db.models import Sum
    from django.db.models.functions import TruncWeek
    from django.utils import timezone

    from apps.nexus_orders.models import OrderLineItem, OrderStatus

    cutoff = timezone.now() - timedelta(weeks=weeks)
    qs = (
        OrderLineItem.objects
        .filter(
            tenant_id=tenant_id,
            variant_id=variant_id,
            order__status__in=[OrderStatus.DELIVERED, OrderStatus.SHIPPED],
            order__created_at__gte=cutoff,
            is_deleted=False,
        )
        .annotate(week=TruncWeek('order__created_at'))
        .values('week')
        .annotate(total=Sum('quantity'))
        .order_by('week')
    )
    return [float(row['total']) for row in qs]
