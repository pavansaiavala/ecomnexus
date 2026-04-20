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
      config: { metric: 'orders_today', format: 'count', icon: 'orders', color: 'purple' },
      layout: { x: 0, y: 0, w: 3, h: 2 },
    },
    {
      id: 'kpi-revenue-today',
      type: 'kpi',
      title: 'Revenue Today',
      config: { metric: 'revenue_today_paise', format: 'currency', icon: 'revenue', color: 'green' },
      layout: { x: 3, y: 0, w: 3, h: 2 },
    },
    {
      id: 'kpi-sla-at-risk',
      type: 'kpi',
      title: 'Orders At SLA Risk',
      config: { metric: 'orders_sla_warning', format: 'count', icon: 'alert', color: 'amber' },
      layout: { x: 6, y: 0, w: 3, h: 2 },
    },
    {
      id: 'kpi-returns-pending',
      type: 'kpi',
      title: 'Returns Pending',
      config: { metric: 'returns_pending', format: 'count', icon: 'returns', color: 'red' },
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
      padding: '18px 22px 14px',
      borderBottom: '1px solid var(--border-light)',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
    }}>
      <span style={{ 
        fontSize: '15px', 
        fontWeight: 700, 
        color: 'var(--text-primary)',
        letterSpacing: '-0.2px',
      }}>
        {title}
      </span>
      {onRemove && (
        <button
          onClick={onRemove}
          style={{
            width: '22px', 
            height: '22px', 
            borderRadius: '6px',
            background: 'var(--red-light)', 
            color: 'var(--red)', 
            border: 'none',
            fontSize: '14px', 
            cursor: 'pointer', 
            display: 'flex',
            alignItems: 'center', 
            justifyContent: 'center',
            transition: 'all 0.15s',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'var(--red)';
            e.currentTarget.style.color = '#fff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'var(--red-light)';
            e.currentTarget.style.color = 'var(--red)';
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
      <div className="animate-in">
        <div className="hero">
          <div className="hero-header">
            <div>
              <div className="hero-title">Dashboard</div>
              <div className="section-subtitle">Your personalized command center</div>
            </div>
          </div>
        </div>
        <div style={{ 
          display: 'flex', 
          justifyContent: 'center', 
          alignItems: 'center',
          padding: '80px 0',
          color: 'var(--text-muted)',
          gap: '12px',
        }}>
          <svg 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="2"
            style={{ width: '20px', height: '20px', animation: 'spin 0.8s linear infinite' }}
          >
            <circle cx="12" cy="12" r="10" strokeOpacity="0.25"/>
            <path d="M12 2a10 10 0 0 1 10 10"/>
          </svg>
          Loading dashboard...
        </div>
      </div>
    );
  }

  return (
    <div className="animate-in">
      {/* Hero Section */}
      <div className="hero">
        <div className="hero-header">
          <div>
            <div className="hero-title">Your total revenue</div>
            <div className="hero-amount">$90,239.00</div>
          </div>
          <div className="hero-actions" style={{ display: 'flex', gap: '10px' }}>
            <button className="btn">
              <svg 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="currentColor" 
                strokeWidth="2" 
                style={{ width: '15px', height: '15px' }}
              >
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
              Select Dates
            </button>
            <button 
              className="btn"
              onClick={() => setEditMode(!editMode)}
              style={{
                background: editMode ? 'var(--purple)' : undefined,
                color: editMode ? '#fff' : undefined,
                borderColor: editMode ? 'var(--purple)' : undefined,
              }}
            >
              <svg 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="currentColor" 
                strokeWidth="2" 
                style={{ width: '15px', height: '15px' }}
              >
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
              </svg>
              {editMode ? 'Done Editing' : 'Filters'}
            </button>
          </div>
        </div>
      </div>

      {/* Edit Mode Controls */}
      {editMode && (
        <div className="animate-in delay-1" style={{ 
          display: 'flex', 
          gap: '10px', 
          marginBottom: '20px',
          padding: '16px 20px',
          background: 'var(--bg-secondary)',
          borderRadius: 'var(--radius-xs)',
          border: '1px solid var(--border)',
        }}>
          <button 
            onClick={() => setShowAdd(true)}
            className="btn btn-purple"
          >
            <svg 
              viewBox="0 0 24 24" 
              fill="none" 
              stroke="currentColor" 
              strokeWidth="2" 
              style={{ width: '15px', height: '15px' }}
            >
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            Add Widget
          </button>
          <button 
            onClick={resetDashboard}
            className="btn"
          >
            Reset to Default
          </button>
          <div style={{ marginLeft: 'auto', fontSize: '13px', color: 'var(--text-muted)' }}>
            Drag to reorder • Resize to adjust
          </div>
        </div>
      )}

      {/* Widgets Grid */}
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
          <div key={w.id} className="chart-card" style={{
            display: 'flex', 
            flexDirection: 'column',
          }}>
            <WidgetHeader 
              title={w.title} 
              onRemove={editMode ? () => removeWidget(w.id) : undefined} 
            />
            <div style={{ flex: 1, minHeight: 0, padding: '20px 22px 24px' }}>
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
