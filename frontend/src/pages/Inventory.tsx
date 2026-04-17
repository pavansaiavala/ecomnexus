import { useState, useEffect } from 'react';
import api from '../services/api';
import type { StockBucket } from '../types';

function Badge({ children, variant }: { children: React.ReactNode; variant: 'success' | 'warning' | 'danger' }) {
  const styles = {
    success: { bg: 'rgba(34,197,94,0.1)', color: '#15803d' },
    warning: { bg: 'rgba(245,158,11,0.1)', color: '#b45309' },
    danger: { bg: 'rgba(239,68,68,0.1)', color: '#b91c1c' }
  };
  const style = styles[variant];
  return (
    <span 
      className="inline-flex items-center font-semibold"
      style={{
        padding: '4px 10px',
        borderRadius: '6px',
        fontSize: '11px',
        background: style.bg,
        color: style.color
      }}
    >
      {children}
    </span>
  );
}

export default function Inventory() {
  const [stockBuckets, setStockBuckets] = useState<StockBucket[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchInventory();
  }, []);

  const fetchInventory = async () => {
    try {
      const response = await api.inventory.getStockBuckets({ page_size: 50 });
      setStockBuckets(response.results);
    } catch (error) {
      console.error('Failed to fetch inventory:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-[var(--orange)] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ padding: '24px 28px 40px' }}>
      {/* Actions Bar */}
      <div className="flex items-center justify-between" style={{ marginBottom: '20px' }}>
        <div className="relative">
          <svg 
            viewBox="0 0 20 20" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="1.5" 
            style={{ 
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '16px', 
              height: '16px', 
              color: 'var(--text-muted)' 
            }}
          >
            <circle cx="9" cy="9" r="5"/>
            <path d="m15 15-3-3"/>
          </svg>
          <input
            type="text"
            placeholder="Search SKU..."
            style={{
              padding: '10px 16px 10px 40px',
              borderRadius: '8px',
              border: '1px solid var(--cream3)',
              background: '#fff',
              fontSize: '14px',
              width: '280px',
              outline: 'none'
            }}
          />
        </div>
        <button 
          className="flex items-center gap-1.5 cursor-pointer transition-all"
          style={{
            padding: '8px 16px',
            borderRadius: '8px',
            fontSize: '12px',
            fontWeight: 600,
            background: 'var(--orange)',
            color: '#fff',
            border: 'none'
          }}
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '14px', height: '14px' }}>
            <path d="M10 4v12M4 10h12"/>
          </svg>
          Adjust Stock
        </button>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-4 gap-4" style={{ marginBottom: '20px' }}>
        <div 
          style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--card-border)',
            borderRadius: 'var(--radius)',
            boxShadow: 'var(--shadow)',
            padding: '16px'
          }}
        >
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500, marginBottom: '4px' }}>Total SKUs</div>
          <div style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.8px', color: 'var(--text-primary)' }}>{stockBuckets.length}</div>
        </div>
        <div 
          style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--card-border)',
            borderRadius: 'var(--radius)',
            boxShadow: 'var(--shadow)',
            padding: '16px'
          }}
        >
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500, marginBottom: '4px' }}>In Stock</div>
          <div style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.8px', color: 'var(--green)' }}>
            {stockBuckets.filter(s => s.available > 0).length}
          </div>
        </div>
        <div 
          style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--card-border)',
            borderRadius: 'var(--radius)',
            boxShadow: 'var(--shadow)',
            padding: '16px'
          }}
        >
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500, marginBottom: '4px' }}>Low Stock</div>
          <div style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.8px', color: 'var(--amber)' }}>
            {stockBuckets.filter(s => s.available > 0 && s.available < 10).length}
          </div>
        </div>
        <div 
          style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--card-border)',
            borderRadius: 'var(--radius)',
            boxShadow: 'var(--shadow)',
            padding: '16px'
          }}
        >
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 500, marginBottom: '4px' }}>Out of Stock</div>
          <div style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.8px', color: 'var(--red)' }}>
            {stockBuckets.filter(s => s.available === 0).length}
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div 
        style={{
          background: 'var(--card-bg)',
          border: '1px solid var(--card-border)',
          borderRadius: 'var(--radius)',
          boxShadow: 'var(--shadow)',
          overflow: 'hidden'
        }}
      >
        <div className="overflow-x-auto">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>SKU</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Warehouse</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Available</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Reserved</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>In Transit</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Total</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {stockBuckets.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '48px', height: '48px', margin: '0 auto 12px', opacity: 0.3 }}>
                      <path d="M2 7l8-4 8 4v8l-8 4-8-4V7z"/>
                    </svg>
                    No inventory data found
                  </td>
                </tr>
              ) : (
                stockBuckets.map((bucket) => (
                  <tr 
                    key={bucket.id}
                    className="cursor-pointer transition-colors"
                    style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(0,0,0,0.015)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 700 }}>{bucket.sku}</div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{bucket.warehouse}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontWeight: 600, fontSize: '13px' }}>{bucket.available}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{bucket.reserved}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{bucket.in_transit}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontWeight: 700, fontSize: '13px' }}>{bucket.total}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {bucket.available === 0 ? (
                        <Badge variant="danger">Out of Stock</Badge>
                      ) : bucket.available < 10 ? (
                        <Badge variant="warning">Low Stock</Badge>
                      ) : (
                        <Badge variant="success">In Stock</Badge>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
