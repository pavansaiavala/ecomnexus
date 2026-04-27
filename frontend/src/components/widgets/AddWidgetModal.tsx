import { useState } from 'react';

const WIDGET_TYPES = [
  {
    type: 'kpi',
    label: 'KPI Card',
    description: 'Display a single metric with trend indicator',
    icon: '🔢',
  },
  {
    type: 'chart',
    label: 'Chart',
    description: 'Line or bar chart showing trends over time',
    icon: '📈',
  },
  {
    type: 'table',
    label: 'Data Table',
    description: 'Tabular view of report data',
    icon: '📋',
  },
  {
    type: 'list',
    label: 'Attention List',
    description: 'List of items needing attention',
    icon: '📌',
  },
];

const KPI_METRICS = [
  { key: 'orders_today', label: 'Orders Today', format: 'count', icon: '📦' },
  { key: 'revenue_today_paise', label: 'Revenue Today', format: 'currency', icon: '💰' },
  { key: 'orders_sla_warning', label: 'Orders At SLA Risk', format: 'count', icon: '⚠️', color: 'amber' },
  { key: 'returns_pending', label: 'Returns Pending', format: 'count', icon: '↩️' },
  { key: 'inventory_low_stock', label: 'Low Stock Items', format: 'count', icon: '📊', color: 'red' },
  { key: 'customers_new_today', label: 'New Customers', format: 'count', icon: '👥' },
];

const CHART_METRICS = [
  { key: 'revenue_by_day', label: 'Revenue by Day', chart_type: 'line' },
  { key: 'orders_by_day', label: 'Orders by Day', chart_type: 'bar' },
  { key: 'customers_by_channel', label: 'Customers by Channel', chart_type: 'bar' },
];

export default function AddWidgetModal({
  onClose, onAdd,
}: {
  onClose: () => void;
  onAdd: (widget: any) => void;
}) {
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [config, setConfig] = useState<any>({});

  const handleAdd = () => {
    if (!selectedType) return;
    
    let widgetConfig = { ...config };
    let title = config.title || 'New Widget';

    if (selectedType === 'kpi') {
      const metric = KPI_METRICS.find(m => m.key === config.metric) || KPI_METRICS[0];
      title = metric.label;
      widgetConfig = { ...metric, ...config };
    } else if (selectedType === 'chart') {
      const metric = CHART_METRICS.find(m => m.key === config.metric) || CHART_METRICS[0];
      title = metric.label;
      widgetConfig = { ...metric, days: 7, ...config };
    } else if (selectedType === 'list') {
      title = config.title || 'Needs Attention';
      widgetConfig.source = config.source || 'attention_feed';
    } else if (selectedType === 'table') {
      title = config.title || 'Report Data';
      widgetConfig.report_id = config.report_id || 'default';
    }

    onAdd({
      type: selectedType,
      title,
      config: widgetConfig,
    });
  };

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 59 }} onClick={onClose} />
      <div style={{
        position: 'fixed', top: '60px', left: '50%', transform: 'translateX(-50%)',
        width: '520px', maxWidth: 'calc(100vw - 40px)',
        background: 'var(--bg)', borderRadius: '12px', zIndex: 60,
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden',
      }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)' }}>
          <h2 style={{ fontSize: '17px', fontWeight: 700 }}>Add Widget</h2>
        </div>

        <div style={{ padding: '24px' }}>
          {!selectedType ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              {WIDGET_TYPES.map(w => (
                <button
                  key={w.type}
                  onClick={() => setSelectedType(w.type)}
                  style={{
                    padding: '16px',
                    textAlign: 'left',
                    background: 'var(--bg)',
                    border: '1.5px solid var(--cream3)',
                    borderRadius: '10px',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ fontSize: '24px', marginBottom: '8px' }}>{w.icon}</div>
                  <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '2px' }}>{w.label}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{w.description}</div>
                </button>
              ))}
            </div>
          ) : (
            <div>
              <button 
                onClick={() => setSelectedType(null)}
                style={{ fontSize: '12px', color: 'var(--purple)', background: 'none', border: 'none', cursor: 'pointer', marginBottom: '16px' }}
              >← Back to widget types</button>

              {(selectedType === 'kpi' || selectedType === 'chart') && (
                <div style={{ marginBottom: '16px' }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                    Metric
                  </label>
                  <select
                    value={config.metric || ''}
                    onChange={(e) => setConfig({ ...config, metric: e.target.value })}
                    style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid var(--cream3)' }}
                  >
                    {(selectedType === 'kpi' ? KPI_METRICS : CHART_METRICS).map(m => (
                      <option key={m.key} value={m.key}>{m.label}</option>
                    ))}
                  </select>
                </div>
              )}

              {selectedType === 'chart' && (
                <div style={{ marginBottom: '16px' }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                    Days
                  </label>
                  <select
                    value={config.days || 7}
                    onChange={(e) => setConfig({ ...config, days: parseInt(e.target.value) })}
                    style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid var(--cream3)' }}
                  >
                    <option value={7}>Last 7 days</option>
                    <option value={14}>Last 14 days</option>
                    <option value={30}>Last 30 days</option>
                    <option value={90}>Last 90 days</option>
                  </select>
                </div>
              )}

              {(selectedType === 'list' || selectedType === 'table') && (
                <div style={{ marginBottom: '16px' }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                    Title
                  </label>
                  <input
                    type="text"
                    value={config.title || ''}
                    onChange={(e) => setConfig({ ...config, title: e.target.value })}
                    placeholder="Widget title"
                    style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid var(--cream3)' }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--cream3)', display: 'flex', justifyContent: 'space-between' }}>
          <button onClick={onClose} style={{
            padding: '9px 16px', background: 'var(--bg)', border: '1px solid var(--cream3)',
            borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer'
          }}>Cancel</button>
          {selectedType && (
            <button onClick={handleAdd} style={{
              padding: '9px 20px', background: 'var(--purple)', color: '#fff',
              border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer'
            }}>Add Widget</button>
          )}
        </div>
      </div>
    </>
  );
}
