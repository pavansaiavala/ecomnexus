import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Download, Loader2, RefreshCw, Calendar, FileText, CheckSquare, Square, Package } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)',
};

const btnPrimary = {
  padding: '8px 14px', background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none',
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

const MANIFEST_ELIGIBLE = ['READY', 'PACKED'];

// ─── Create Manifest Modal (P13-C) ────────────────────────────────────────────
const CreateManifestModal = ({
  carriers,
  selectedShipmentIds,
  onClose,
  onCreated,
}: {
  carriers: any[];
  selectedShipmentIds: string[];
  onClose: () => void;
  onCreated: (result: { manifest_id: string; manifest_number: string; pdf_url: string }) => void;
}) => {
  const { success, error: toastError } = useToast();
  const [carrierId, setCarrierId] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!carrierId) {
      toastError('Please select a carrier');
      return;
    }
    setSaving(true);
    try {
      const result: any = await api.logistics.createManifest({
        shipment_ids: selectedShipmentIds,
        carrier_id: carrierId,
      });
      success(`Manifest ${result.manifest_number || result.manifest_id} created`);
      onCreated(result);
    } catch {
      toastError('Failed to create manifest');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: '440px', maxWidth: '94vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Create Manifest</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1 }}>×</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Shipment count summary */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px', background: 'var(--bg-secondary)', borderRadius: '8px' }}>
            <Package size={16} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: '13px', fontWeight: 600 }}>
              {selectedShipmentIds.length} shipment{selectedShipmentIds.length !== 1 ? 's' : ''} selected
            </span>
          </div>

          {/* Carrier */}
          <div>
            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
              Carrier <span style={{ color: 'var(--red)' }}>*</span>
            </label>
            <select
              value={carrierId}
              onChange={e => setCarrierId(e.target.value)}
              style={inp}
            >
              <option value="">Select carrier...</option>
              {carriers.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <button onClick={onClose} style={{ ...btnSecondary, flex: 1, justifyContent: 'center' }}>
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!carrierId || saving}
              style={{ ...btnPrimary, flex: 1, justifyContent: 'center', opacity: (!carrierId || saving) ? 0.5 : 1 }}
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : 'Create Manifest'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── Main ManifestsTab ────────────────────────────────────────────────────────
const ManifestsTab = () => {
  const [manifests, setManifests] = useState<any[]>([]);
  const [carriers, setCarriers] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const { success, error: toastError } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [manifestsRes, carriersRes, shipmentsRes] = await Promise.all([
        api.logistics.listManifests().catch(() => ({ results: [] })),
        api.logistics.listCarriers().catch(() => ({ results: [] })),
        api.logistics.listShipments().catch(() => ({ results: [] })),
      ]);
      setManifests((manifestsRes as any).results ?? (Array.isArray(manifestsRes) ? manifestsRes : []));
      setCarriers((carriersRes as any).results ?? (Array.isArray(carriersRes) ? carriersRes : []));
      const allShipments: any[] = (shipmentsRes as any).results ?? (Array.isArray(shipmentsRes) ? shipmentsRes : []);
      setShipments(allShipments.filter(s => MANIFEST_ELIGIBLE.includes(s.status)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === shipments.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(shipments.map(s => s.id)));
    }
  };

  const handleManifestCreated = (result: any) => {
    setShowCreate(false);
    setSelectedIds(new Set());
    if (result.pdf_url) {
      window.open(result.pdf_url, '_blank');
    }
    load();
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

  const allSelected = shipments.length > 0 && selectedIds.size === shipments.length;
  const someSelected = selectedIds.size > 0 && selectedIds.size < shipments.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileText size={18} style={{ color: 'var(--accent)' }} />
          <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Manifests</h3>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
          <button
            onClick={() => setShowCreate(true)}
            disabled={selectedIds.size === 0}
            style={{ ...btnPrimary, opacity: selectedIds.size === 0 ? 0.4 : 1, cursor: selectedIds.size === 0 ? 'not-allowed' : 'pointer' }}
          >
            <Plus size={14} /> Create Manifest {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}
          </button>
        </div>
      </div>

      {/* Eligible Shipments for Manifest */}
      {shipments.length > 0 && (
        <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', background: 'var(--cream2)', borderBottom: '1px solid var(--card-border)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Package size={14} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Ready / Packed Shipments — select to include in manifest
            </span>
            {selectedIds.size > 0 && (
              <span style={{ marginLeft: 'auto', fontSize: '11px', fontWeight: 600, color: 'var(--accent)' }}>
                {selectedIds.size} selected
              </span>
            )}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr>
                <th style={{ ...th, width: '40px', paddingRight: '8px' }}>
                  <button
                    onClick={toggleSelectAll}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', color: allSelected ? 'var(--accent)' : 'var(--text-muted)' }}
                    title={allSelected ? 'Deselect all' : 'Select all'}
                  >
                    {allSelected ? <CheckSquare size={15} /> : someSelected ? <CheckSquare size={15} style={{ opacity: 0.5 }} /> : <Square size={15} />}
                  </button>
                </th>
                <th style={th}>AWB</th>
                <th style={th}>Order</th>
                <th style={th}>Carrier</th>
                <th style={th}>Status</th>
                <th style={th}>Destination</th>
              </tr>
            </thead>
            <tbody>
              {shipments.map(s => {
                const checked = selectedIds.has(s.id);
                return (
                  <tr
                    key={s.id}
                    onClick={() => toggleSelect(s.id)}
                    style={{ cursor: 'pointer', background: checked ? 'rgba(200,64,10,0.04)' : undefined, borderBottom: '1px solid var(--cream2)' }}
                  >
                    <td style={{ ...td, width: '40px', paddingRight: '8px' }}>
                      <div style={{ color: checked ? 'var(--accent)' : 'var(--text-muted)' }}>
                        {checked ? <CheckSquare size={15} /> : <Square size={15} />}
                      </div>
                    </td>
                    <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '12px', fontWeight: 600 }}>{s.awb || s.id}</td>
                    <td style={{ ...td, fontFamily: 'var(--mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>{s.order_number || '—'}</td>
                    <td style={td}>{s.carrier_name || s.carrier_code || '—'}</td>
                    <td style={td}>
                      <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '20px', background: 'rgba(59,130,246,0.1)', color: 'var(--blue)' }}>
                        {s.status}
                      </span>
                    </td>
                    <td style={{ ...td, color: 'var(--text-secondary)' }}>{s.destination_city || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Manifests Table */}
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
                  <Loader2 size={20} className="animate-spin" style={{ color: 'var(--accent)' }} />
                </td>
              </tr>
            )}
            {!loading && manifests.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                  No manifests yet. Select shipments above and create one.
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

      {/* Create Manifest Modal */}
      {showCreate && (
        <CreateManifestModal
          carriers={carriers}
          selectedShipmentIds={Array.from(selectedIds)}
          onClose={() => setShowCreate(false)}
          onCreated={handleManifestCreated}
        />
      )}
    </div>
  );
};

export default ManifestsTab;
