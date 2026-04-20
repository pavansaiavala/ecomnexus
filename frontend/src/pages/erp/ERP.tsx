import { useState, useEffect } from 'react';
import api from '../../services/api';

export default function ERP() {
  const [syncLogs, setSyncLogs] = useState([]);
  const [mappings, setMappings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [logsRes, mappingsRes] = await Promise.all([
        api.erp.listSyncLogs(),
        api.erp.listMappings(),
      ]);
      setSyncLogs(logsRes.results || logsRes || []);
      setMappings(mappingsRes.results || mappingsRes || []);
    } catch (err) {
      console.error('Failed to load ERP data', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: '28px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: 700 }}>ERP Integration</h1>
      <p style={{ color: 'var(--text-muted)' }}>Manage ERP sync logs and field mappings</p>
      
      {loading ? (
        <div>Loading...</div>
      ) : (
        <div>
          <p>Sync Logs: {syncLogs.length}</p>
          <p>Field Mappings: {mappings.length}</p>
        </div>
      )}
    </div>
  );
}
