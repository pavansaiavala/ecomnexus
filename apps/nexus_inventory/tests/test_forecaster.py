"""Demand forecaster unit tests — pure algorithmic, no DB required."""
import math
import pytest

from apps.nexus_inventory.services.forecaster import (
    _sma,
    _ewm,
    _linear_trend,
    _coefficient_of_variation,
    select_model,
    forecast,
    REORDER_LEAD_DAYS,
)


# ── Simple Moving Average ──────────────────────────────────────────────────────

class TestSMA:
    def test_basic_average_of_four(self):
        assert _sma([10, 20, 30, 40]) == 25.0

    def test_window_uses_last_n_values(self):
        # window=4 uses last 4 of [100, 10, 20, 30, 40]
        assert _sma([100, 10, 20, 30, 40], window=4) == 25.0

    def test_empty_returns_zero(self):
        assert _sma([]) == 0.0

    def test_single_value_returns_that_value(self):
        assert _sma([42]) == 42.0

    def test_window_larger_than_list_uses_all(self):
        # window=10 but only 3 values
        assert _sma([10, 20, 30], window=10) == 20.0

    def test_returns_float(self):
        result = _sma([1, 2, 3])
        assert isinstance(result, float)

    def test_identical_values(self):
        assert _sma([7, 7, 7, 7]) == 7.0

    def test_default_window_is_four(self):
        # Last 4 of [5, 5, 5, 10, 20, 30, 40]
        assert _sma([5, 5, 5, 10, 20, 30, 40]) == 25.0


# ── Exponential Weighted Mean ──────────────────────────────────────────────────

class TestEWM:
    def test_empty_returns_zero(self):
        assert _ewm([]) == 0.0

    def test_single_value_returns_that_value(self):
        assert _ewm([55]) == 55.0

    def test_high_alpha_weights_recent_value(self):
        # alpha=0.9 strongly weights last value (50)
        result = _ewm([10, 10, 10, 50], alpha=0.9)
        assert result > 40

    def test_low_alpha_smooths_spike(self):
        # alpha=0.1 barely moves toward spike
        result = _ewm([10, 10, 10, 100], alpha=0.1)
        assert result < 20

    def test_constant_series_returns_constant(self):
        result = _ewm([5, 5, 5, 5], alpha=0.3)
        assert abs(result - 5.0) < 0.001

    def test_returns_float(self):
        result = _ewm([1, 2, 3])
        assert isinstance(result, float)

    def test_default_alpha_is_point_three(self):
        # Manually compute: start=1, then alpha=0.3
        # result after [1,2,3]: step1=1, step2=0.3*2+0.7*1=1.3, step3=0.3*3+0.7*1.3=1.81
        result = _ewm([1, 2, 3])
        assert abs(result - 1.81) < 0.001


# ── Linear Trend ──────────────────────────────────────────────────────────────

class TestLinearTrend:
    def test_increasing_series_predicts_higher(self):
        result = _linear_trend([10, 20, 30, 40, 50])
        assert result > 50

    def test_flat_series_predicts_same(self):
        result = _linear_trend([20, 20, 20, 20])
        assert abs(result - 20.0) < 0.5

    def test_single_value_returns_that_value(self):
        result = _linear_trend([42])
        assert result == 42

    def test_decreasing_series_predicts_lower(self):
        result = _linear_trend([50, 40, 30, 20, 10])
        assert result < 10

    def test_returns_float_for_two_values(self):
        result = _linear_trend([10, 20])
        assert isinstance(result, float)

    def test_two_value_linear(self):
        # slope=10, mean=15, n=2, x_mean=0.5
        # prediction at x=1.5: 15 + 10*(1.5-0.5) = 25
        result = _linear_trend([10, 20])
        assert abs(result - 25.0) < 0.01


# ── Coefficient of Variation ───────────────────────────────────────────────────

class TestCoefficientOfVariation:
    def test_constant_series_returns_zero(self):
        assert _coefficient_of_variation([5, 5, 5, 5]) == 0.0

    def test_empty_returns_zero(self):
        assert _coefficient_of_variation([]) == 0.0

    def test_all_zeros_returns_zero(self):
        assert _coefficient_of_variation([0, 0, 0]) == 0.0

    def test_variable_series_nonzero(self):
        result = _coefficient_of_variation([1, 10, 1, 10])
        assert result > 0

    def test_returns_float(self):
        result = _coefficient_of_variation([1, 2, 3, 4])
        assert isinstance(result, float)

    def test_high_variance_series_has_high_cv(self):
        low_var = _coefficient_of_variation([10, 11, 10, 11])
        high_var = _coefficient_of_variation([1, 100, 1, 100])
        assert high_var > low_var


# ── Model Selection ────────────────────────────────────────────────────────────

class TestSelectModel:
    def test_high_variance_selects_ewm(self):
        # CV > 0.5 triggers EWM
        model = select_model([1, 100, 1, 100, 1, 100])
        assert model == 'EWM'

    def test_trending_selects_trend_or_sma(self):
        model = select_model([10, 20, 30, 40, 50, 60, 70, 80])
        assert model in ('TREND', 'SMA')

    def test_stable_data_selects_sma_or_other(self):
        model = select_model([20, 21, 19, 20, 21, 20])
        assert model in ('SMA', 'EWM', 'TREND')

    def test_fewer_than_four_values_selects_sma(self):
        model = select_model([10, 20, 30])
        assert model == 'SMA'

    def test_empty_selects_sma(self):
        model = select_model([])
        assert model == 'SMA'

    def test_returns_string(self):
        model = select_model([5, 5, 5, 5, 5])
        assert isinstance(model, str)

    def test_model_is_known_value(self):
        model = select_model([10, 10, 10, 10, 10, 10])
        assert model in ('SMA', 'EWM', 'TREND')


# ── Forecast function ──────────────────────────────────────────────────────────

class TestForecast:
    def test_empty_sales_returns_zero_predicted(self):
        result = forecast([])
        assert result['predicted_qty'] == 0

    def test_empty_sales_no_reorder(self):
        result = forecast([])
        assert result['reorder_suggested'] is False

    def test_empty_sales_has_required_keys(self):
        result = forecast([])
        for key in ('predicted_qty', 'lower_bound', 'upper_bound',
                    'confidence', 'model_used', 'reorder_suggested', 'reorder_qty'):
            assert key in result

    def test_reorder_suggested_when_stock_below_reorder_point(self):
        result = forecast([50, 60, 55], stock_on_hand=5, safety_stock=10)
        assert result['reorder_suggested'] is True

    def test_reorder_qty_positive_when_reorder_suggested(self):
        result = forecast([50, 60, 55], stock_on_hand=5, safety_stock=10)
        assert result['reorder_qty'] > 0

    def test_no_reorder_when_stock_high(self):
        result = forecast([10, 10, 10], stock_on_hand=500, safety_stock=5)
        assert result['reorder_suggested'] is False

    def test_predicted_non_negative(self):
        result = forecast([5, 3, 4, 6, 2])
        assert result['predicted_qty'] >= 0

    def test_lower_bound_non_negative(self):
        result = forecast([5, 3, 4, 6, 2])
        assert result['lower_bound'] >= 0

    def test_upper_bound_gte_lower_bound(self):
        result = forecast([5, 3, 4, 6, 2])
        assert result['upper_bound'] >= result['lower_bound']

    def test_predicted_is_integer(self):
        result = forecast([10, 20, 30])
        assert isinstance(result['predicted_qty'], int)

    def test_model_used_is_string(self):
        result = forecast([10, 20, 30])
        assert isinstance(result['model_used'], str)

    def test_high_variance_uses_ewm(self):
        result = forecast([1, 100, 1, 100, 1, 100])
        assert result['model_used'] == 'EWM'

    def test_trending_data_uses_trend_or_sma(self):
        result = forecast([10, 20, 30, 40, 50, 60, 70, 80])
        assert result['model_used'] in ('TREND', 'SMA')

    def test_reorder_qty_zero_when_no_reorder(self):
        result = forecast([10, 10, 10], stock_on_hand=500, safety_stock=5)
        assert result['reorder_qty'] == 0

    def test_confidence_is_between_zero_and_one(self):
        result = forecast([10, 20, 30])
        assert 0.0 <= result['confidence'] <= 1.0


# ── REORDER_LEAD_DAYS constant ─────────────────────────────────────────────────

class TestReorderLeadDays:
    def test_reorder_lead_days_is_positive_integer(self):
        assert isinstance(REORDER_LEAD_DAYS, int)
        assert REORDER_LEAD_DAYS > 0

    def test_reorder_lead_days_is_seven(self):
        assert REORDER_LEAD_DAYS == 7
