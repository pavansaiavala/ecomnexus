import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Trash2,
  History,
  Search,
  Loader2,
  ChevronDown,
  ChevronRight,
  Shield,
  AlertTriangle,
  User as UserIcon,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { hasAccess, type UserRole } from '../../utils/rbac';
import api from '../../services/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Customer {
  id: string;
  first_name?: string;
  last_name?: string;
  name?: string;
  email?: string;
  phone?: string;
}

interface ConsentRecord {
  id: string;
  subject_type?: string;
  subject_id?: string;
  purpose?: string;
  action?: string;
  version?: string;
  created_at?: string;
}

type PrivacyTab = 'export' | 'delete' | 'history';

// ─── Shared styles ────────────────────────────────────────────────────────────

const cardStyle: React.CSSProperties = {
  background: 'var(--card-bg)',
  border: '1px solid var(--card-border)',
  borderRadius: 'var(--radius)',
  boxShadow: 'var(--shadow)',
  padding: '20px',
};

const inp: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '8px',
  border: '1px solid var(--card-border)',
  fontSize: '13px',
  background: 'var(--card-bg)',
};

const btnPrimary: React.CSSProperties = {
  padding: '9px 16px',
  background: 'var(--orange)',
  color: '#fff',
  border: 'none',
  borderRadius: '8px',
  fontSize: '13px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
};

const btnDanger: React.CSSProperties = {
  ...btnPrimary,
  background: 'var(--red, #ef4444)',
};

const btnSecondary: React.CSSProperties = {
  padding: '9px 16px',
  background: 'var(--card-bg)',
  color: 'var(--text-secondary)',
  border: '1px solid var(--card-border)',
  borderRadius: '8px',
  fontSize: '13px',
  fontWeight: 600,
  cursor: 'pointer',
};

// ─── Customer search (debounced) ──────────────────────────────────────────────

interface CustomerSearchProps {
  selected: Customer | null;
  onSelect: (c: Customer | null) => void;
}

function CustomerSearch({ selected, onSelect }: CustomerSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!query.trim() || selected) {
      setResults([]);
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res: any = await api.customers.list({ search: query.trim(), page_size: 8 });
        setResults(Array.isArray(res?.results) ? res.results : Array.isArray(res) ? res : []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [query, selected]);

  const customerLabel = (c: Customer) => {
    const name =
      c.name ||
      [c.first_name, c.last_name].filter(Boolean).join(' ') ||
      c.email ||
      c.phone ||
      c.id;
    return name;
  };

  if (selected) {
    return (
      <div
        style={{
          ...cardStyle,
          padding: '14px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <UserIcon size={18} style={{ color: 'var(--orange)', flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: 600,
                fontSize: '13px',
                color: 'var(--text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {customerLabel(selected)}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {selected.email || selected.phone || selected.id}
            </div>
          </div>
        </div>
        <button type="button" onClick={() => onSelect(null)} style={btnSecondary}>
          Change
        </button>
      </div>
    );
  }

  return (
    <div>
      <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
        Find customer (phone or email)
      </label>
      <div style={{ position: 'relative' }}>
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: 12,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-muted)',
          }}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. +91 98xxxxxxxx or jane@example.com"
          style={{ ...inp, paddingLeft: 32 }}
        />
      </div>
      {loading && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <Loader2 size={14} className="animate-spin" style={{ color: 'var(--orange)' }} />
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Searching…</span>
        </div>
      )}
      {results.length > 0 && (
        <div
          style={{
            ...cardStyle,
            padding: 0,
            marginTop: 8,
            maxHeight: 260,
            overflowY: 'auto',
          }}
        >
          {results.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c)}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '10px 14px',
                background: 'transparent',
                border: 'none',
                borderBottom: '1px solid var(--card-border)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                {customerLabel(c)}
              </span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {[c.email, c.phone].filter(Boolean).join(' · ') || c.id}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Collapsible JSON tree ────────────────────────────────────────────────────

function JsonNode({ name, value, depth = 0 }: { name?: string; value: unknown; depth?: number }) {
  const [open, setOpen] = useState(depth < 1);
  const isObj = value !== null && typeof value === 'object';
  const isArr = Array.isArray(value);

  if (!isObj) {
    return (
      <div style={{ paddingLeft: depth * 14, fontSize: 12, fontFamily: 'var(--mono, monospace)' }}>
        {name !== undefined && (
          <span style={{ color: 'var(--text-muted)' }}>{name}: </span>
        )}
        <span style={{ color: 'var(--text-primary)' }}>
          {value === null ? 'null' : JSON.stringify(value)}
        </span>
      </div>
    );
  }

  const entries = isArr
    ? (value as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);
  const size = entries.length;

  return (
    <div style={{ paddingLeft: depth * 14 }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
          fontSize: 12,
          fontFamily: 'var(--mono, monospace)',
          color: 'var(--text-primary)',
        }}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {name !== undefined && <span style={{ color: 'var(--text-muted)' }}>{name}</span>}
        <span style={{ color: 'var(--text-muted)' }}>
          {name !== undefined ? ': ' : ''}
          {isArr ? `[${size}]` : `{${size}}`}
        </span>
      </button>
      {open &&
        entries.map(([k, v]) => (
          <JsonNode key={k} name={k} value={v} depth={depth + 1} />
        ))}
    </div>
  );
}

// ─── Export tab ───────────────────────────────────────────────────────────────

function ExportTab() {
  const { success, error: toastError } = useToast();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [bundle, setBundle] = useState<Record<string, unknown> | null>(null);

  const requestExport = useCallback(async () => {
    if (!customer) return;
    setRequesting(true);
    setBundle(null);
    try {
      const data = (await api.compliance.exportCustomer(customer.id)) as Record<string, unknown>;
      setBundle(data);
      success('Export ready');
    } catch (e: any) {
      toastError(e?.response?.data?.detail || e?.message || 'Export failed');
    } finally {
      setRequesting(false);
    }
  }, [customer, success, toastError]);

  const download = useCallback(() => {
    if (!bundle || !customer) return;
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dsar-export-${customer.id}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [bundle, customer]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 880 }}>
      <CustomerSearch selected={customer} onSelect={(c) => { setCustomer(c); setBundle(null); }} />

      {customer && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={btnPrimary} onClick={requestExport} disabled={requesting}>
            {requesting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            Request export
          </button>
          {bundle && (
            <button type="button" style={btnSecondary} onClick={download}>
              Download JSON
            </button>
          )}
        </div>
      )}

      {bundle && (
        <div style={{ ...cardStyle, padding: 16, background: 'var(--cream, #fafaf7)' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
            DSAR EXPORT BUNDLE
          </div>
          <JsonNode value={bundle} />
        </div>
      )}
    </div>
  );
}

// ─── Delete tab ───────────────────────────────────────────────────────────────

function DeleteTab() {
  const { success, error: toastError } = useToast();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [reason, setReason] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);

  const reasonValid = reason.trim().length >= 10;
  const canConfirm = confirmText === 'DELETE';

  const runErase = useCallback(async () => {
    if (!customer || !reasonValid || !canConfirm) return;
    setSubmitting(true);
    try {
      const data = (await api.compliance.eraseCustomer(
        customer.id,
        reason.trim()
      )) as Record<string, unknown>;
      setSummary(data);
      success('Customer data erased');
      setShowConfirm(false);
      setConfirmText('');
      setReason('');
    } catch (e: any) {
      toastError(e?.response?.data?.detail || e?.message || 'Erase failed');
    } finally {
      setSubmitting(false);
    }
  }, [customer, reason, reasonValid, canConfirm, success, toastError]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 680 }}>
      <div
        style={{
          ...cardStyle,
          background: 'rgba(239,68,68,0.06)',
          borderColor: 'rgba(239,68,68,0.2)',
          display: 'flex',
          gap: 10,
        }}
      >
        <AlertTriangle size={18} style={{ color: 'var(--red, #ef4444)', flexShrink: 0 }} />
        <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
          Erasure is irreversible. Customer PII will be anonymised across orders, addresses,
          consent records and engagement logs. Legal retention rules still apply.
        </div>
      </div>

      <CustomerSearch
        selected={customer}
        onSelect={(c) => {
          setCustomer(c);
          setSummary(null);
        }}
      />

      {customer && (
        <>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 6 }}>
              Reason for erasure (required, min 10 characters)
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
              placeholder="e.g. GDPR Art.17 request received via privacy@ on 2026-04-18"
              style={{ ...inp, resize: 'vertical', fontFamily: 'inherit' }}
            />
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
              {reason.trim().length} / 10 characters minimum
            </div>
          </div>

          <div>
            <button
              type="button"
              style={{
                ...btnDanger,
                opacity: reasonValid ? 1 : 0.55,
                cursor: reasonValid ? 'pointer' : 'not-allowed',
              }}
              onClick={() => setShowConfirm(true)}
              disabled={!reasonValid}
            >
              <Trash2 size={14} /> Erase customer
            </button>
          </div>
        </>
      )}

      {summary && (
        <div style={cardStyle}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Erasure summary</div>
          <JsonNode value={summary} />
        </div>
      )}

      {showConfirm && customer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setShowConfirm(false);
          }}
        >
          <div style={{ ...cardStyle, maxWidth: 460, width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <AlertTriangle size={20} style={{ color: 'var(--red, #ef4444)' }} />
              <h3 style={{ fontSize: 15, fontWeight: 700 }}>Confirm erasure</h3>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
              You are about to permanently erase personal data for this customer. Type{' '}
              <strong>DELETE</strong> to confirm.
            </p>
            <input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Type DELETE"
              style={inp}
              autoFocus
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                style={btnSecondary}
                onClick={() => {
                  setShowConfirm(false);
                  setConfirmText('');
                }}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="button"
                style={{ ...btnDanger, opacity: canConfirm ? 1 : 0.55 }}
                onClick={runErase}
                disabled={!canConfirm || submitting}
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                Erase permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Consent history tab ─────────────────────────────────────────────────────

function HistoryTab() {
  const { error: toastError } = useToast();
  const [subjectId, setSubjectId] = useState('');
  const [records, setRecords] = useState<ConsentRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await api.compliance.listConsentRecords(
        subjectId.trim() ? { subject_id: subjectId.trim(), page_size: 50 } : { page_size: 50 }
      );
      const list: ConsentRecord[] = Array.isArray(res?.results)
        ? res.results
        : Array.isArray(res)
        ? res
        : [];
      setRecords(list);
    } catch (e: any) {
      toastError(e?.response?.data?.detail || 'Failed to load consent records');
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [subjectId, toastError]);

  useEffect(() => {
    load();
    // Only auto-load on first mount; explicit refresh on filter change via Apply.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 6 }}>
            Filter by subject ID (optional)
          </label>
          <input
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            placeholder="customer or anonymous id"
            style={inp}
          />
        </div>
        <button type="button" style={btnPrimary} onClick={load} disabled={loading}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
          Apply
        </button>
      </div>

      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 48, textAlign: 'center' }}>
            <Loader2 size={22} className="animate-spin" style={{ color: 'var(--orange)' }} />
          </div>
        ) : records.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
            <History size={28} style={{ opacity: 0.4, marginBottom: 8 }} />
            <p style={{ fontSize: 13 }}>No consent records yet</p>
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'var(--cream-2, #f1f5f9)' }}>
                <th style={thStyle}>When</th>
                <th style={thStyle}>Subject</th>
                <th style={thStyle}>Purpose</th>
                <th style={thStyle}>Action</th>
                <th style={thStyle}>Version</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id} style={{ borderTop: '1px solid var(--card-border)' }}>
                  <td style={tdStyle}>
                    {r.created_at
                      ? new Date(r.created_at).toLocaleString('en-IN')
                      : '—'}
                  </td>
                  <td style={tdStyle}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {r.subject_type || '—'}
                    </div>
                    <div style={{ fontFamily: 'var(--mono, monospace)', fontSize: 12 }}>
                      {r.subject_id || '—'}
                    </div>
                  </td>
                  <td style={tdStyle}>{r.purpose || '—'}</td>
                  <td style={tdStyle}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 4,
                        background:
                          r.action === 'GRANTED'
                            ? 'rgba(34,197,94,0.1)'
                            : 'rgba(239,68,68,0.1)',
                        color: r.action === 'GRANTED' ? 'var(--green)' : 'var(--red)',
                      }}
                    >
                      {r.action || '—'}
                    </span>
                  </td>
                  <td style={tdStyle}>{r.version || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const thStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '10px 14px',
  fontSize: 11,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  color: 'var(--text-muted)',
};
const tdStyle: React.CSSProperties = {
  padding: '10px 14px',
  verticalAlign: 'top',
};

// ─── Main component ───────────────────────────────────────────────────────────

export default function PrivacyCenter() {
  const { user } = useAuth();
  const [tab, setTab] = useState<PrivacyTab>('export');

  const allowed = useMemo(
    () => hasAccess(user?.role as UserRole | undefined, 'settings', 'edit'),
    [user]
  );

  if (!allowed) {
    return (
      <div style={{ ...cardStyle, textAlign: 'center', padding: 48 }}>
        <Shield size={32} style={{ color: 'var(--text-muted)', opacity: 0.5, marginBottom: 12 }} />
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>
          Admin permission required
        </h3>
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          The Privacy Center is restricted to Settings admins (OWNER, SUPER_ADMIN, IT_ADMIN).
        </p>
      </div>
    );
  }

  const tabs: { id: PrivacyTab; label: string; icon: React.ReactNode }[] = [
    { id: 'export', label: 'Data Export', icon: <Download size={14} /> },
    { id: 'delete', label: 'Data Deletion', icon: <Trash2 size={14} /> },
    { id: 'history', label: 'Consent History', icon: <History size={14} /> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div
        style={{
          display: 'flex',
          gap: 4,
          background: 'var(--card-bg)',
          borderRadius: 10,
          padding: 4,
          width: 'fit-content',
          border: '1px solid var(--card-border)',
        }}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 14px',
              borderRadius: 8,
              border: 'none',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              background: tab === t.id ? 'var(--orange)' : 'transparent',
              color: tab === t.id ? '#fff' : 'var(--text-secondary)',
            }}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'export' && <ExportTab />}
      {tab === 'delete' && <DeleteTab />}
      {tab === 'history' && <HistoryTab />}
    </div>
  );
}
