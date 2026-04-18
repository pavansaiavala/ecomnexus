import { useState, useEffect } from 'react';
import api from '../../services/api';
import { formatCurrencyCompact } from '../../lib/utils';

export default function KPIWidget({ config }: { config: any }) {
  const [value, setValue] = useState<number | null>(null);
  const [previous, setPrevious] = useState<number | null>(null);

  useEffect(() => {
    // Generic metric fetch from backend metric endpoint
    (api as any).metrics?.get?.(config.metric).then((res: any) => {
      setValue(res.value);
      setPrevious(res.previous);
    }).catch(() => { setValue(0); });
  }, [config.metric]);

  const formatted = (() => {
    if (value === null) return '—';
    if (config.format === 'currency') return formatCurrencyCompact(value);
    if (config.format === 'percentage') return `${value.toFixed(1)}%`;
    return value.toLocaleString();
  })();

  const delta = value !== null && previous !== null && previous !== 0
    ? ((value - previous) / previous) * 100
    : null;

  const colorMap: Record<string, string> = {
    amber: 'var(--amber)', red: 'var(--red)', green: 'var(--green)',
    blue: 'var(--blue)', purple: 'var(--purple)',
  };

  return (
    <div style={{ padding: '16px 18px', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '6px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {config.icon && <span style={{ fontSize: '20px' }}>{config.icon}</span>}
        <div style={{ fontSize: '28px', fontWeight: 700, color: colorMap[config.color] ?? 'var(--text-primary)', lineHeight: 1 }}>
          {formatted}
        </div>
      </div>
      {delta !== null && (
        <div style={{ fontSize: '11px', color: delta >= 0 ? 'var(--green)' : 'var(--red)' }}>
          {delta >= 0 ? '↑' : '↓'} {Math.abs(delta).toFixed(1)}% vs previous period
        </div>
      )}
      {value === null && (
        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Fetching...</div>
      )}
    </div>
  );
}
