import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Edit2, Loader2, RefreshCw, IndianRupee, X, Check } from 'lucide-react';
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

const td = { padding: '11px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)' };

const fmtPaise = (n: number) => `₹${((n || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const EMPTY_FORM = {
  carrier: '', carrier_code: '', zone: '', service_type: 'SURFACE',
  base_rate_paise: '', per_kg_rate_paise: '', cod_charge_paise: '',
  min_weight_grams: '', max_weight_grams: '',
};

const RateCardsTab = () => {
  const [cards, setCards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<typeof EMPTY_FORM>({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.logistics.listRateCards({ page_size: 200 })
      .then((d: any) => setCards(d.results ?? (Array.isArray(d) ? d : [])))
      .catch(() => toastError('Failed to load rate cards'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setShowModal(true);
  };

  const openEdit = (card: any) => {
    setEditing(card);
    setForm({
      carrier: card.carrier_name || card.carrier || '',
      carrier_code: card.carrier_code || '',
      zone: card.zone || '',
      service_type: card.service_type || 'SURFACE',
      base_rate_paise: String(card.base_rate_paise ?? card.base_rate ?? ''),
      per_kg_rate_paise: String(card.per_kg_rate_paise ?? card.per_kg_rate ?? ''),
      cod_charge_paise: String(card.cod_charge_paise ?? ''),
      min_weight_grams: String(card.min_weight_grams ?? ''),
      max_weight_grams: String(card.max_weight_grams ?? ''),
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.carrier || !form.zone) return;
    setSaving(true);
    try {
      const payload: any = {
        carrier: form.carrier,
        carrier_code: form.carrier_code || form.carrier.toUpperCase(),
        zone: form.zone,
        service_type: form.service_type,
        base_rate_paise: Number(form.base_rate_paise) || 0,
        per_kg_rate_paise: Number(form.per_kg_rate_paise) || 0,
        cod_charge_paise: Number(form.cod_charge_paise) || 0,
      };
      if (form.min_weight_grams) payload.min_weight_grams = Number(form.min_weight_grams);
      if (form.max_weight_grams) payload.max_weight_grams = Number(form.max_weight_grams);

      if (editing) {
        await api.logistics.updateRateCard(editing.id, payload);
        success('Rate card updated');
      } else {
        await api.logistics.createRateCard(payload);
        success('Rate card created');
      }
      setShowModal(false);
      load();
    } catch {
      toastError('Failed to save rate card');
    } finally {
      setSaving(false);
    }
  };

  const f = (key: keyof typeof EMPTY_FORM) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  // Group by carrier
  const byCarrier = cards.reduce<Record<string, any[]>>((acc, c) => {
    const key = c.carrier_name || c.carrier || 'Unknown';
    (acc[key] = acc[key] ?? []).push(c);
    return acc;
  }, {});

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <IndianRupee size={18} style={{ color: 'var(--accent)' }} />
          <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Rate Cards</h3>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
          <button onClick={openCreate} style={btnPrimary}><Plus size={14} /> Add Rate Card</button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--accent)' }} />
        </div>
      ) : Object.keys(byCarrier).length === 0 ? (
        <div style={{ ...cardStyle, padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
          No rate cards configured. Add one to get started.
        </div>
      ) : (
        Object.entries(byCarrier).map(([carrier, items]) => (
          <div key={carrier}>
            <h4 style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '8px' }}>
              {carrier}
            </h4>
            <div style={{ ...cardStyle, padding: 0, overflow: 'hidden', marginBottom: '16px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={th}>Zone</th>
                    <th style={th}>Service</th>
                    <th style={th}>Base Rate</th>
                    <th style={th}>Per KG</th>
                    <th style={th}>COD Charge</th>
                    <th style={th}>Min Weight</th>
                    <th style={th}>Max Weight</th>
                    <th style={{ ...th, textAlign: 'center' }}>Edit</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((c) => (
                    <tr key={c.id}>
                      <td style={{ ...td, fontWeight: 600 }}>{c.zone}</td>
                      <td style={td}>
                        <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: 'var(--cream2)' }}>
                          {c.service_type}
                        </span>
                      </td>
                      <td style={{ ...td, fontFamily: 'var(--mono)' }}>{fmtPaise(c.base_rate_paise ?? c.base_rate)}</td>
                      <td style={{ ...td, fontFamily: 'var(--mono)' }}>{fmtPaise(c.per_kg_rate_paise ?? c.per_kg_rate)}</td>
                      <td style={{ ...td, fontFamily: 'var(--mono)' }}>{fmtPaise(c.cod_charge_paise)}</td>
                      <td style={td}>{c.min_weight_grams ? `${c.min_weight_grams}g` : '—'}</td>
                      <td style={td}>{c.max_weight_grams ? `${c.max_weight_grams}g` : '—'}</td>
                      <td style={{ ...td, textAlign: 'center' }}>
                        <button onClick={() => openEdit(c)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '4px' }}>
                          <Edit2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: '520px', maxWidth: '94vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>{editing ? 'Edit Rate Card' : 'Add Rate Card'}</h3>
              <button onClick={() => setShowModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Carrier Name *</label>
                  <input value={form.carrier} onChange={f('carrier')} style={inp} placeholder="e.g. Delhivery" />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Carrier Code</label>
                  <input value={form.carrier_code} onChange={f('carrier_code')} style={inp} placeholder="e.g. DELHIVERY" />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Zone *</label>
                  <input value={form.zone} onChange={f('zone')} style={inp} placeholder="e.g. Zone A, Local, Metro" />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Service Type</label>
                  <select value={form.service_type} onChange={f('service_type')} style={inp}>
                    <option value="SURFACE">Surface</option>
                    <option value="EXPRESS">Express</option>
                    <option value="OVERNIGHT">Overnight</option>
                    <option value="ECONOMY">Economy</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Base Rate (paise)</label>
                  <input type="number" value={form.base_rate_paise} onChange={f('base_rate_paise')} style={inp} placeholder="e.g. 4500" />
                  {form.base_rate_paise && <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>{fmtPaise(Number(form.base_rate_paise))}</p>}
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Per KG Rate (paise)</label>
                  <input type="number" value={form.per_kg_rate_paise} onChange={f('per_kg_rate_paise')} style={inp} placeholder="e.g. 1200" />
                  {form.per_kg_rate_paise && <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>{fmtPaise(Number(form.per_kg_rate_paise))}</p>}
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>COD Charge (paise)</label>
                  <input type="number" value={form.cod_charge_paise} onChange={f('cod_charge_paise')} style={inp} placeholder="e.g. 2500" />
                  {form.cod_charge_paise && <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>{fmtPaise(Number(form.cod_charge_paise))}</p>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Min Weight (grams)</label>
                  <input type="number" value={form.min_weight_grams} onChange={f('min_weight_grams')} style={inp} placeholder="e.g. 0" />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Max Weight (grams)</label>
                  <input type="number" value={form.max_weight_grams} onChange={f('max_weight_grams')} style={inp} placeholder="e.g. 5000" />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button onClick={() => setShowModal(false)} style={{ ...btnSecondary, flex: 1, justifyContent: 'center' }}>
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={!form.carrier || !form.zone || saving}
                  style={{ ...btnPrimary, flex: 1, justifyContent: 'center', opacity: form.carrier && form.zone ? 1 : 0.5 }}
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  {editing ? 'Save Changes' : 'Add Rate Card'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RateCardsTab;
