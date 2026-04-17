import { useState, useEffect, useCallback } from 'react';
import { Users, BarChart3, Wallet, Search, Star, Loader2 } from 'lucide-react';
import api from '../../services/api';

const fmt = (n: any) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const cardStyle = { 
  background: 'var(--card-bg)', border: '1px solid var(--card-border)', 
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px' 
};

export default function Vendors() {
  const [vendors, setVendors] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.vendors.getVendors().catch(() => []);
      setVendors(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const totalSales = vendors.reduce((a, v) => a + (v.totalSales || 0), 0);
  const activeVendors = vendors.filter(v => v.status === 'ACTIVE').length;
  const filtered = vendors.filter(v => v.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
        {[
          { label: 'Total Vendor GMV', value: fmt(totalSales), color: 'var(--blue)' },
          { label: 'Active Sellers', value: activeVendors, color: 'var(--green)' },
          { label: 'Pending Payouts', value: fmt(vendors.reduce((a, v) => a + (v.balance || 0), 0)), color: 'var(--orange)' },
          { label: 'Avg Commission', value: '12%', color: 'var(--purple)' },
        ].map((s, i) => (
          <div key={i} style={cardStyle}>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.label}</p>
            <p style={{ fontSize: '22px', fontWeight: 700, color: s.color, marginTop: '4px' }}>{s.value}</p>
          </div>
        ))}
      </div>

      <div style={{ position: 'relative', width: '280px' }}>
        <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
        <input 
          placeholder="Search vendors..." value={search} onChange={e => setSearch(e.target.value)}
          style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }}
        />
      </div>

      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
          <thead style={{ background: 'var(--cream-2)' }}>
            <tr>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Vendor</th>
              <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
              <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Balance</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={3} style={{ textAlign: 'center', padding: '48px 0' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></td></tr>}
            {!loading && filtered.length === 0 && <tr><td colSpan={3} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-muted)' }}>No vendors found</td></tr>}
            {!loading && filtered.map((v: any) => (
              <tr key={v.id} style={{ borderBottom: '1px solid var(--cream-2)' }}>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'var(--cream-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600 }}>{v.name[0]}</div>
                    <div>
                      <p style={{ fontWeight: 600 }}>{v.name}</p>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{v.email}</p>
                    </div>
                  </div>
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px', background: v.status === 'ACTIVE' ? 'var(--green)' : 'var(--amber)', color: '#fff' }}>{v.status}</span>
                </td>
                <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 600 }}>{fmt(v.balance || 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
