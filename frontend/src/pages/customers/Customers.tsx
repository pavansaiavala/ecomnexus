import { useState, useEffect } from 'react';
import api from '../../services/api';
import type { Customer } from '../../types';

function Badge({ children, variant }: { children: React.ReactNode; variant: 'success' | 'default' | 'purple' }) {
  const styles = {
    success: { bg: 'rgba(34,197,94,0.1)', color: '#15803d' },
    default: { bg: 'var(--cream2)', color: 'var(--text-secondary)' },
    purple: { bg: 'rgba(139,92,246,0.1)', color: '#7c3aed' }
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

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchCustomers();
  }, []);

  const fetchCustomers = async () => {
    try {
      const response = await api.customers.getCustomers({ page_size: 50 });
      setCustomers(response.results);
    } catch (error) {
      console.error('Failed to fetch customers:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (paise: number) => {
    return `₹${(paise / 100).toLocaleString('en-IN')}`;
  };

  const getInitials = (firstName: string, lastName: string) => {
    return `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase();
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
            placeholder="Search customers..."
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
          Add Customer
        </button>
      </div>

      {/* Customers Table */}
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
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Customer</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Contact</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Orders</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Total Spent</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Loyalty</th>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ width: '48px', height: '48px', margin: '0 auto 12px', opacity: 0.3 }}>
                      <circle cx="10" cy="7" r="3"/>
                      <path d="M4 18c0-3.314 2.686-6 6-6s6 2.686 6 6"/>
                    </svg>
                    No customers found
                  </td>
                </tr>
              ) : (
                customers.map((customer) => (
                  <tr 
                    key={customer.id}
                    className="cursor-pointer transition-colors"
                    style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(0,0,0,0.015)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                  >
                    <td style={{ padding: '12px 16px' }}>
                      <div className="flex items-center gap-3">
                        <div 
                          className="flex items-center justify-center"
                          style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '50%',
                            background: 'linear-gradient(135deg, #ff6b35 0%, #f59e0b 100%)',
                            fontSize: '12px',
                            fontWeight: 700,
                            color: 'white'
                          }}
                        >
                          {getInitials(customer.first_name, customer.last_name)}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '13px' }}>
                            {customer.first_name} {customer.last_name}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{customer.email}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '1px' }}>{customer.phone}</div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontWeight: 600, fontSize: '13px' }}>{customer.total_orders}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontWeight: 700, fontSize: '13px' }}>{formatCurrency(customer.total_spent)}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <Badge variant="purple">{customer.loyalty_points} pts</Badge>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <Badge variant={customer.is_active ? 'success' : 'default'}>
                        {customer.is_active ? 'Active' : 'Inactive'}
                      </Badge>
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
