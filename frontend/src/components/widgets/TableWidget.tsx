import { useState, useEffect } from 'react';
import api from '../../services/api';

export default function TableWidget({ config }: { config: any }) {
  const [data, setData] = useState<any[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    // Fetch data from report endpoint
    api.reports.runCustomReport(config.report_id || 'default', { limit: 5 }).then((res: any) => {
      setData(res.rows ?? []);
      setColumns(res.columns ?? (res.rows?.[0] ? Object.keys(res.rows[0]) : []));
      setLoading(false);
    }).catch(() => {
      setData([]);
      setLoading(false);
    });
  }, [config.report_id]);

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
        Loading...
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div style={{ padding: '16px' }}>
        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
          {config.title}
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center', padding: '20px' }}>
          No data available
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '16px', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
        {config.title}
      </div>
      <div style={{ flex: 1, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
          <thead>
            <tr>
              {columns.slice(0, 4).map(col => (
                <th key={col} style={{ padding: '6px 8px', textAlign: 'left', fontWeight: 700, borderBottom: '1px solid rgba(0,0,0,0.06)', whiteSpace: 'nowrap' }}>
                  {col.replace(/_/g, ' ')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => (
              <tr key={i}>
                {columns.slice(0, 4).map(col => (
                  <td key={col} style={{ padding: '6px 8px', borderBottom: '1px solid rgba(0,0,0,0.03)' }}>
                    {row[col] ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
