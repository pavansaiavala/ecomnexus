import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Download, Loader2, RefreshCw, Calendar, FileText } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)',
};

const btnPrimary = {
  padding: '8px 14px', background: 'var(--purple)', color: '#fff', border: 'none',
  borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};

const btnSecondary = {
  padding: '8px 14px', background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer',
  display: 'flex', alignItems: 'center', gap: '6px',
};

const inp = {
  width: '100%', padding: '10px 12px', borderRadius: '8px',
  border: '1px solid var(--card-border)', fontSize: '13px', boxSizing: 'border-box' as const,
};

const th = {
  padding: '10px 16px', textAlign: 'left' as const, fontSize: '11px',
  fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)',
  background: 'var(--cream2)',
};

const td = {
  padding: '11px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)',
};

const STATUS_CFG: Record<string, { bg: string; color: string }> = {
  DRAFT:      { bg: 'rgba(245,158,11,0.1)',  color: 'var(--amber)' },
  GENERATED:  { bg: 'rgba(59,130,246,0.1)',  color: 'var(--blue)' },
  DISPATCHED: { bg: 'rgba(34,197,94,0.1)',   color: 'var(--green)' },
};

const ManifestsTab = () => {
  const [manifests, setManifests] = useState<any[]>([]);
  const [carriers, setCarriers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const { success, error: toastError } = useToast();

  const [form, setForm] = useState({
    carrier_id: '',
    manifest_date: new Date().toISOString().slice(0, 10),
    shipment_ids: [] as string[],
    shipment_ids_raw: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [manifestsRes, carriersRes] = await Promise.all([
        api.logistics.listManifests().catch(() => ({ results: [] })),
        api.logistics.listCarriers().catch(() => ({ results: [] })),
      ]);
      setManifests((manifestsRes as any).results ?? (Array.isArray(manifestsRes) ? manifestsRes : []));
      setCarriers((carriersRes as any).results ?? (Array.isArray(carriersRes) ? carriersRes : []));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async () => {
    if (!form.carrier_id) return;
    setSaving(true);
    try {
      const payload: any = {
        carrier_id: form.carrier_id,
        manifest_date: form.manifest_date,
      };
      const ids = form.shipment_ids_raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length > 0) payload.shipment_ids = ids;

      await api.logistics.createManifest(payload);
      success('Manifest created successfully');
      setShowCreate(false);
      setForm({ carrier_id: '', manifest_date: new Date().toISOString().slice(0, 10), shipment_ids: [], shipment_ids_raw: '' });
      load();
    } catch {
      toastError('Failed to create manifest');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async (manifest: any) => {
    if (manifest.pdf_url) {
      window.open(manifest.pdf_url, '_blank');
      return;
    }
    setDownloading(manifest.id);
    try {
      const token = localStorage.getItem('nexus_access_token');
      const res = await fetch(`/api/logistics/manifests/${manifest.id}/pdf/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('PDF not available');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `manifest-${manifest.manifest_number || manifest.id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toastError('Failed to download PDF');
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileText size={18} style={{ color: 'var(--purple)' }} />
          <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Manifests</h3>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
          <button onClick={() => setShowCreate(true)} style={btnPrimary}>
            <Plus size={14} /> Create Manifest
          </button>
        </div>
      </div>

      {/* Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>Manifest #</th>
              <th style={th}>Date</th>
              <th style={th}>Carrier</th>
              <th style={th}>Orders</th>
              <th style={th}>Status</th>
              <th style={{ ...th, textAlign: 'center' }}>Download</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '48px' }}>
                  <Loader2 size={20} className="animate-spin" style={{ color: 'var(--purple)' }} />
                </td>
              </tr>
            )}
            {!loading && manifests.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                  No manifests yet. Create one to get started.
                </td>
              </tr>
            )}
            {!loading && manifests.map((m) => {
              const sc = STATUS_CFG[m.status] || STATUS_CFG.DRAFT;
              return (
                <tr key={m.id}>
                  <td style={{ ...td, fontFamily: 'var(--mono)', fontWeight: 700, color: 'var(--blue)', fontSize: '12px' }}>
                    {m.manifest_number || m.id}
                  </td>
                  <td style={{ ...td, fontSize: '12px', color: 'var(--text-muted)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Calendar size={12} />
                      {m.manifest_date || (m.created_at ? new Date(m.created_at).toLocaleDateString('en-IN') : '—')}
                    </div>
                  </td>
                  <td style={{ ...td, fontWeight: 600 }}>{m.carrier_name || m.carrier || '—'}</td>
                  <td style={td}>{m.shipments_count ?? m.order_count ?? 0}</td>
                  <td style={td}>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: sc.bg, color: sc.color }}>
                      {m.status}
                    </span>
                  </td>
                  <td style={{ ...td, textAlign: 'center' }}>
                    <button
                      onClick={() => handleDownloadPdf(m)}
                      disabled={downloading === m.id}
                      style={{ ...btnSecondary, padding: '4px 10px', fontSize: '11px', margin: '0 auto' }}
                    >
                      {downloading === m.id
                        ? <Loader2 size={12} className="animate-spin" />
                        : <Download size={12} />}
                      PDF
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: '24px', width: '460px', maxWidth: '94vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Create Manifest</h3>
              <button onClick={() => setShowCreate(false)} style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Carrier *</label>
                <select
                  value={form.carrier_id}
                  onChange={(e) => setForm((f) => ({ ...f, carrier_id: e.target.value }))}
                  style={inp}
                >
                  <option value="">Select carrier...</option>
                  {carriers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Manifest Date</label>
                <input
                  type="date"
                  value={form.manifest_date}
                  onChange={(e) => setForm((f) => ({ ...f, manifest_date: e.target.value }))}
                  style={inp}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Order / Shipment IDs{' '}
                  <span style={{ fontSize: '11px', fontWeight: 400, color: 'var(--text-muted)' }}>(comma-separated, optional)</span>
                </label>
                <textarea
                  value={form.shipment_ids_raw}
                  onChange={(e) => setForm((f) => ({ ...f, shipment_ids_raw: e.target.value }))}
                  rows={3}
                  style={{ ...inp, resize: 'none' }}
                  placeholder="e.g. SHIP001, SHIP002, SHIP003"
                />
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Leave blank to auto-include all ready-to-dispatch shipments for this carrier.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button onClick={() => setShowCreate(false)} style={{ ...btnSecondary, flex: 1, justifyContent: 'center' }}>
                  Cancel
                </button>
                <button
                  onClick={handleCreate}
                  disabled={!form.carrier_id || saving}
                  style={{ ...btnPrimary, flex: 1, justifyContent: 'center', opacity: form.carrier_id ? 1 : 0.5 }}
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : 'Create Manifest'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManifestsTab;
