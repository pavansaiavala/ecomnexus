import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Loader2, RefreshCw, X, Check } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

const cardStyle = {
  background: 'var(--card-bg)', border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '20px',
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
  border: '1px solid var(--card-border)', fontSize: '13px',
  background: 'var(--card-bg)', boxSizing: 'border-box' as const,
};

// Known categories — ungrouped flags fall into 'Other'
const CATEGORIES: Record<string, string[]> = {
  'Checkout & Payments': ['new_checkout_flow', 'upi_payments', 'bnpl_enabled', 'cod_enabled'],
  'Logistics': ['auto_manifest', 'smart_routing', 'ndr_automation', 'real_time_tracking'],
  'B2B': ['b2b_portal', 'b2b_credit_limit', 'b2b_bulk_orders'],
  'Analytics': ['advanced_reports', 'ai_forecasting', 'cohort_analysis'],
  'Storefront': ['new_pdp_design', 'ai_recommendations', 'wishlist_v2'],
};

const getCategory = (key: string): string => {
  for (const [cat, keys] of Object.entries(CATEGORIES)) {
    if (keys.includes(key)) return cat;
  }
  return 'Other';
};

const FeatureFlagsTab = () => {
  const [flags, setFlags] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [form, setForm] = useState({ key: '', description: '', category: '', enabled: false });
  const { success, error: toastError } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api.settings.listFeatureFlags()
      .then((d: any) => setFlags(d.results ?? (Array.isArray(d) ? d : [])))
      .catch(() => toastError('Failed to load feature flags'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleToggle = async (flag: any) => {
    const id = flag.id ?? flag.key ?? flag.feature_key;
    setToggling(id);
    const next = !flag.enabled;
    setFlags((prev) => prev.map((f) => (f.id ?? f.key) === id ? { ...f, enabled: next } : f));
    try {
      await api.settings.toggleFeatureFlag(flag.key || flag.feature_key, next);
      success(`Flag ${next ? 'enabled' : 'disabled'}`);
    } catch {
      setFlags((prev) => prev.map((f) => (f.id ?? f.key) === id ? { ...f, enabled: flag.enabled } : f));
      toastError('Failed to toggle flag');
    } finally {
      setToggling(null);
    }
  };

  const handleDelete = async (flag: any) => {
    if (!confirm(`Delete feature flag "${flag.key || flag.feature_key}"?`)) return;
    try {
      await api.settings.deleteFeatureFlag(flag.key || flag.feature_key);
      success('Flag deleted');
      load();
    } catch {
      toastError('Failed to delete flag');
    }
  };

  const handleCreate = async () => {
    if (!form.key) return;
    setSaving(true);
    try {
      await api.settings.createFeatureFlag({
        key: form.key.toLowerCase().replace(/\s+/g, '_'),
        description: form.description,
        enabled: form.enabled,
        ...(form.category ? { category: form.category } : {}),
      });
      success('Feature flag created');
      setShowModal(false);
      setForm({ key: '', description: '', category: '', enabled: false });
      load();
    } catch {
      toastError('Failed to create flag');
    } finally {
      setSaving(false);
    }
  };

  // Group flags by category
  const byCategory = flags.reduce<Record<string, any[]>>((acc, flag) => {
    const cat = flag.category || getCategory(flag.key || flag.feature_key || '');
    (acc[cat] = acc[cat] ?? []).push(flag);
    return acc;
  }, {});

  // Sort categories: known ones first, then 'Other'
  const sortedCategories = Object.keys(byCategory).sort((a, b) => {
    if (a === 'Other') return 1;
    if (b === 'Other') return -1;
    return a.localeCompare(b);
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Feature Flags</h3>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
            Toggle features on/off without redeployment. Changes take effect immediately.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button onClick={load} style={btnSecondary}><RefreshCw size={13} /> Refresh</button>
          <button onClick={() => setShowModal(true)} style={btnPrimary}><Plus size={14} /> Add Flag</button>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '48px' }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
        </div>
      ) : flags.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
          No feature flags defined
        </div>
      ) : (
        sortedCategories.map((cat) => (
          <div key={cat}>
            <h4 style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '8px' }}>
              {cat}
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {byCategory[cat].map((flag) => {
                const id = flag.id ?? flag.key ?? flag.feature_key;
                const key = flag.key || flag.feature_key;
                const isToggling = toggling === id;
                return (
                  <div key={id} style={{ ...cardStyle, padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', opacity: flag.enabled ? 1 : 0.7 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
                        <span style={{ fontFamily: 'var(--mono)', fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {key}
                        </span>
                        <span style={{
                          fontSize: '9px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px',
                          background: flag.enabled ? 'rgba(34,197,94,0.12)' : 'var(--cream2)',
                          color: flag.enabled ? 'var(--green)' : 'var(--text-muted)',
                        }}>
                          {flag.enabled ? 'ON' : 'OFF'}
                        </span>
                      </div>
                      {flag.description && (
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>{flag.description}</p>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <button
                        onClick={() => handleToggle(flag)}
                        disabled={isToggling}
                        style={{
                          width: '44px', height: '24px', borderRadius: '12px', padding: '2px',
                          background: flag.enabled ? 'var(--purple)' : 'var(--text-muted)',
                          border: 'none', cursor: isToggling ? 'wait' : 'pointer',
                          opacity: isToggling ? 0.6 : 1, transition: 'background 0.2s',
                        }}
                      >
                        <div style={{
                          width: '20px', height: '20px', borderRadius: '50%', background: 'var(--bg)',
                          transform: flag.enabled ? 'translateX(20px)' : 'translateX(0)',
                          transition: 'transform 0.2s',
                        }} />
                      </button>
                      <button
                        onClick={() => handleDelete(flag)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', padding: '4px' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}

      {/* Create Modal */}
      {showModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '24px', width: '420px', maxWidth: '94vw', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Add Feature Flag</h3>
              <button onClick={() => setShowModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Flag Key *</label>
                <input
                  value={form.key}
                  onChange={(e) => setForm((f) => ({ ...f, key: e.target.value }))}
                  style={inp}
                  placeholder="e.g. new_checkout_flow"
                />
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Spaces will be converted to underscores, key will be lowercased.
                </p>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Description</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  style={inp}
                  placeholder="What does this flag control?"
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  style={inp}
                >
                  <option value="">Uncategorised</option>
                  {Object.keys(CATEGORIES).map((c) => <option key={c} value={c}>{c}</option>)}
                  <option value="Other">Other</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="checkbox"
                  id="flag_enabled"
                  checked={form.enabled}
                  onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                />
                <label htmlFor="flag_enabled" style={{ fontSize: '13px', cursor: 'pointer' }}>Enable immediately</label>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button onClick={() => setShowModal(false)} style={{ ...btnSecondary, flex: 1, justifyContent: 'center' }}>
                  Cancel
                </button>
                <button
                  onClick={handleCreate}
                  disabled={!form.key || saving}
                  style={{ ...btnPrimary, flex: 1, justifyContent: 'center', opacity: form.key ? 1 : 0.5 }}
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  Create Flag
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FeatureFlagsTab;
