import { useState, useEffect } from 'react';
import api from '../../services/api';

export default function Warranty() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const res = await api.warranty.listRecords();
      setRecords(res.results || res || []);
    } catch (err) {
      console.error('Failed to load warranty data', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: '28px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: 700 }}>Warranty Management</h1>
      <p style={{ color: 'var(--text-muted)' }}>Track product warranties and handle claims</p>
      
      {loading ? (
        <div>Loading...</div>
      ) : (
        <div>
          <p>Warranty Records: {records.length}</p>
        </div>
      )}
    </div>
  );
}
