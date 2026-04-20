import { useState, useEffect } from 'react';
import api from '../../services/api';

export default function FastCommerce() {
  const [zones, setZones] = useState([]);
  const [darkStores, setDarkStores] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [zonesRes, storesRes] = await Promise.all([
        api.fastCommerce.listZones(),
        api.fastCommerce.listDarkStores(),
      ]);
      setZones(zonesRes.results || zonesRes || []);
      setDarkStores(storesRes.results || storesRes || []);
    } catch (err) {
      console.error('Failed to load fast commerce data', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: '28px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: 700 }}>Fast Commerce</h1>
      <p style={{ color: 'var(--text-muted)' }}>Manage quick commerce zones, dark stores and delivery slots</p>
      
      {loading ? (
        <div>Loading...</div>
      ) : (
        <div>
          <p>Delivery Zones: {zones.length}</p>
          <p>Dark Stores: {darkStores.length}</p>
        </div>
      )}
    </div>
  );
}
