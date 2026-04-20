import { useState, useEffect } from 'react';
import api from '../../services/api';

export default function POS() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const res = await api.pos.listSessions();
      setSessions(res.results || res || []);
    } catch (err) {
      console.error('Failed to load POS data', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: '28px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: 700 }}>Point of Sale</h1>
      <p style={{ color: 'var(--text-muted)' }}>Manage POS sessions and sales</p>
      
      {loading ? (
        <div>Loading...</div>
      ) : (
        <div>
          <p>Sessions: {sessions.length}</p>
        </div>
      )}
    </div>
  );
}
