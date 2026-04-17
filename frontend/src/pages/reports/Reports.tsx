import { useState } from 'react';
import { BarChart3, Download, FileText, TrendingUp, Calendar, Filter } from 'lucide-react';

const cardStyle = { 
  background: 'var(--card-bg)', border: '1px solid var(--card-border)', 
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px' 
};

export default function Reports() {
  const [dateRange, setDateRange] = useState('last30');

  const reportTypes = [
    { id: 'sales', label: 'Sales Report', desc: 'Revenue, orders, and channel performance', icon: TrendingUp },
    { id: 'inventory', label: 'Inventory Report', desc: 'Stock levels and movement analysis', icon: BarChart3 },
    { id: 'finance', label: 'Finance Report', desc: 'Payouts, GST, and reconciliation', icon: FileText },
    { id: 'logistics', label: 'Logistics Report', desc: 'Shipments, NDR, and carrier performance', icon: BarChart3 },
  ];

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{ display: 'flex', gap: '6px', background: 'var(--card-bg)', padding: '4px', borderRadius: '8px' }}>
          {['last7', 'last30', 'last90', 'custom'].map(r => (
            <button 
              key={r} 
              onClick={() => setDateRange(r)}
              style={{
                padding: '8px 14px', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
                background: dateRange === r ? 'var(--orange)' : 'transparent',
                color: dateRange === r ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
              }}
            >
              {r === 'last7' ? 'Last 7 days' : r === 'last30' ? 'Last 30 days' : r === 'last90' ? 'Last 90 days' : 'Custom'}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
        {reportTypes.map(r => {
          const Icon = r.icon;
          return (
            <div key={r.id} style={cardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(255,107,53,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon size={20} style={{ color: 'var(--orange)' }} />
                </div>
                <div>
                  <h3 style={{ fontWeight: 600 }}>{r.label}</h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{r.desc}</p>
                </div>
              </div>
              <button style={{
                width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid var(--card-border)',
                background: 'var(--card-bg)', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
              }}>
                <Download size={14} /> Download CSV
              </button>
            </div>
          );
        })}
      </div>

      <div style={cardStyle}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '16px' }}>Scheduled Reports</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: '13px' }}>No scheduled reports. Configure automated reports in settings.</p>
      </div>
    </div>
  );
}
