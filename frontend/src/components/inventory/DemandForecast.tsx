import { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import api from '../../services/api';
import AIBadge from '../ui/AIBadge';

interface DemandForecastProps {
  sku: string;
}

interface ForecastResult {
  predicted_demand_30d: number;
  suggested_reorder_qty: number;
  confidence_score: number; // 0–100
}

export default function DemandForecast({ sku }: DemandForecastProps) {
  const [result, setResult] = useState<ForecastResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const fetchForecast = async () => {
    if (loading) return;
    setLoading(true);
    setError(false);
    setResult(null);
    try {
      const data = await api.zeron.getDemandForecast(sku) as ForecastResult;
      setResult(data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  // Idle — show Forecast button
  if (!result && !loading && !error) {
    return (
      <button
        onClick={fetchForecast}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: '4px 10px',
          background: 'linear-gradient(135deg, rgba(99,102,241,0.1), rgba(99,102,241,0.1))',
          border: '1px solid rgba(99,102,241,0.25)',
          borderRadius: '6px',
          fontSize: '11px',
          fontWeight: 600,
          color: 'var(--ai, #6366F1)',
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <Sparkles size={11} />
        Forecast
      </button>
    );
  }

  // Loading
  if (loading) {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--text-muted)' }}>
        <Loader2 size={12} className="animate-spin" />
        Forecasting…
      </div>
    );
  }

  // Error
  if (error) {
    return (
      <button
        onClick={fetchForecast}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          fontSize: '11px',
          color: 'var(--red)',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        ↺ Retry
      </button>
    );
  }

  if (!result) return null;

  const { predicted_demand_30d, suggested_reorder_qty, confidence_score } = result;

  return (
    <div
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        gap: '7px',
        padding: '9px 11px',
        background: 'linear-gradient(135deg, rgba(99,102,241,0.04), rgba(99,102,241,0.04))',
        border: '1px solid rgba(99,102,241,0.18)',
        borderRadius: '8px',
        minWidth: '190px',
        verticalAlign: 'top',
      }}
    >
      {/* AI confidence badge */}
      <AIBadge
        score={confidence_score}
        label={`${Math.round(confidence_score)}% confidence`}
        size="sm"
        tooltipContent={`AI demand forecast confidence: ${Math.round(confidence_score)}%`}
      />

      {/* Metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
        <div>
          <div style={{ fontSize: '9px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '2px' }}>
            Demand / 30d
          </div>
          <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)' }}>
            {predicted_demand_30d} units
          </div>
        </div>
        <div>
          <div style={{ fontSize: '9px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '2px' }}>
            Reorder Qty
          </div>
          <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--blue)' }}>
            {suggested_reorder_qty} units
          </div>
        </div>
      </div>

      {/* Dismiss */}
      <button
        onClick={() => { setResult(null); setError(false); }}
        style={{ fontSize: '10px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}
      >
        ✕ clear
      </button>
    </div>
  );
}
