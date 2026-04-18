import { useState, useEffect, useMemo } from 'react';
import { Responsive } from 'react-grid-layout';
import { WidthProvider } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';

import KPIWidget from '../components/widgets/KPIWidget';
import ChartWidget from '../components/widgets/ChartWidget';
import TableWidget from '../components/widgets/TableWidget';
import ListWidget from '../components/widgets/ListWidget';
import AddWidgetModal from '../components/widgets/AddWidgetModal';
import api from '../services/api';

const ResponsiveGridLayout = WidthProvider(Responsive);

interface WidgetConfig {
  id: string;
  type: 'kpi' | 'chart' | 'table' | 'list';
  title: string;
  config: any;
  layout: { x: number; y: number; w: number; h: number };
}

// Default widgets for new users
function getDefaultWidgets(): WidgetConfig[] {
  return [
    {
      id: 'kpi-orders-today',
      type: 'kpi',
      title: 'Orders Today',
      config: { metric: 'orders_today', format: 'count', icon: '📦' },
      layout: { x: 0, y: 0, w: 3, h: 2 },
    },
    {
      id: 'kpi-revenue-today',
      type: 'kpi',
      title: 'Revenue Today',
      config: { metric: 'revenue_today_paise', format: 'currency', icon: '💰' },
      layout: { x: 3, y: 0, w: 3, h: 2 },
    },
    {
      id: 'kpi-sla-at-risk',
      type: 'kpi',
      title: 'Orders At SLA Risk',
      config: { metric: 'orders_sla_warning', format: 'count', icon: '⚠️', color: 'amber' },
      layout: { x: 6, y: 0, w: 3, h: 2 },
    },
    {
      id: 'kpi-returns-pending',
      type: 'kpi',
      title: 'Returns Pending',
      config: { metric: 'returns_pending', format: 'count', icon: '↩️' },
      layout: { x: 9, y: 0, w: 3, h: 2 },
    },
    {
      id: 'chart-revenue-7d',
      type: 'chart',
      title: 'Revenue — Last 7 Days',
      config: { metric: 'revenue_by_day', chart_type: 'line', days: 7 },
      layout: { x: 0, y: 2, w: 8, h: 4 },
    },
    {
      id: 'list-needs-attention',
      type: 'list',
      title: 'Needs Attention',
      config: { source: 'attention_feed' },
      layout: { x: 8, y: 2, w: 4, h: 4 },
    },
  ];
}

// Widget header component
function WidgetHeader({ title, onRemove }: { title: string; onRemove?: () => void }) {
  return (
    <div style={{
      padding: '12px 16px 8px',
      borderBottom: '1px solid rgba(0,0,0,0.04)',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
    }}>
      <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
        {title}
      </span>
      {onRemove && (
        <button
          onClick={onRemove}
          style={{
            width: '20px', height: '20px', borderRadius: '50%',
            background: 'var(--red)', color: '#fff', border: 'none',
            fontSize: '12px', cursor: 'pointer', display: 'flex',
            alignItems: 'center', justifyContent: 'center',
          }}
        >×</button>
      )}
    </div>
  );
}

export default function Dashboard() {
  const [widgets, setWidgets] = useState<WidgetConfig[]>([]);
  const [editMode, setEditMode] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Load user's saved dashboard layout
  useEffect(() => {
    setIsLoading(true);
    api.settings.get('dashboard_layout').then((res: any) => {
      if (res?.value?.widgets && res.value.widgets.length > 0) {
        setWidgets(res.value.widgets);
      } else {
        setWidgets(getDefaultWidgets());
      }
      setIsLoading(false);
    }).catch(() => {
      setWidgets(getDefaultWidgets());
      setIsLoading(false);
    });
  }, []);

  const saveLayout = async (newWidgets: WidgetConfig[]) => {
    setWidgets(newWidgets);
    try {
      await api.settings.set('dashboard_layout', { widgets: newWidgets });
    } catch {
      // Silent fail — layout still works in memory
    }
  };

  const onLayoutChange = (layouts: any) => {
    if (!editMode) return;
    const newWidgets = widgets.map(w => {
      const newLayout = layouts.find((l: any) => l.i === w.id);
      return newLayout ? { ...w, layout: { x: newLayout.x, y: newLayout.y, w: newLayout.w, h: newLayout.h } } : w;
    });
    saveLayout(newWidgets);
  };

  const addWidget = (widget: Omit<WidgetConfig, 'id' | 'layout'>) => {
    const newWidget: WidgetConfig = {
      ...widget,
      id: `widget-${Date.now()}`,
      layout: { x: 0, y: 999, w: 4, h: 4 },  // Will be auto-positioned
    };
    saveLayout([...widgets, newWidget]);
    setShowAdd(false);
  };

  const removeWidget = (id: string) => {
    saveLayout(widgets.filter(w => w.id !== id));
  };

  const resetDashboard = () => {
    if (confirm('Reset dashboard to default layout?')) {
      saveLayout(getDefaultWidgets());
    }
  };

  const layouts = useMemo(() => ({
    lg: widgets.map(w => ({ i: w.id, ...w.layout })),
  }), [widgets]);

  if (isLoading) {
    return (
      <div style={{ padding: '24px 28px 40px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h1 style={{ fontSize: '24px', fontWeight: 700 }}>Dashboard</h1>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px', color: 'var(--text-muted)' }}>
          Loading dashboard...
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '24px 28px 40px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700 }}>Dashboard</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
            {editMode ? 'Drag widgets to reorder, resize to adjust size' : 'Your personalized command center'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          {editMode && (
            <>
              <button onClick={() => setShowAdd(true)}
                style={{ padding: '8px 14px', background: 'var(--orange)', color: '#fff',
                  border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
              >+ Add Widget</button>
              <button onClick={resetDashboard}
                style={{ padding: '8px 14px', background: '#fff', color: 'var(--text-muted)',
                  border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
              >Reset</button>
            </>
          )}
          <button onClick={() => setEditMode(!editMode)}
            style={{ padding: '8px 14px',
              background: editMode ? 'var(--green)' : '#fff',
              color: editMode ? '#fff' : 'var(--text-primary)',
              border: `1px solid ${editMode ? 'var(--green)' : 'var(--cream3)'}`,
              borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
          >{editMode ? '✓ Done Editing' : '✎ Edit Dashboard'}</button>
        </div>
      </div>

      <ResponsiveGridLayout
        className="layout"
        layouts={layouts}
        breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480 }}
        cols={{ lg: 12, md: 10, sm: 6, xs: 4 }}
        rowHeight={80}
        isDraggable={editMode}
        isResizable={editMode}
        onLayoutChange={onLayoutChange}
        margin={[16, 16]}
      >
        {widgets.map(w => (
          <div key={w.id} style={{
            background: '#fff', border: '1px solid var(--cream3)', borderRadius: '10px',
            overflow: 'hidden', display: 'flex', flexDirection: 'column',
          }}>
            <WidgetHeader 
              title={w.title} 
              onRemove={editMode ? () => removeWidget(w.id) : undefined} 
            />
            <div style={{ flex: 1, minHeight: 0 }}>
              {w.type === 'kpi' && <KPIWidget config={w.config} />}
              {w.type === 'chart' && <ChartWidget config={w.config} />}
              {w.type === 'table' && <TableWidget config={w.config} />}
              {w.type === 'list' && <ListWidget config={w.config} />}
            </div>
          </div>
        ))}
      </ResponsiveGridLayout>

      {showAdd && <AddWidgetModal onClose={() => setShowAdd(false)} onAdd={addWidget} />}
    </div>
  );
}
