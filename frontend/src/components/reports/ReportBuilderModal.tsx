import { useState } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface ReportDraft {
  name: string;
  description: string;
  domain: string;
  filters: Array<{ field: string; operator: string; value: any }>;
  columns: string[];
  group_by: string | null;
  sort_by: string | null;
  sort_direction: 'ASC' | 'DESC';
  limit: number | null;
}

const emptyDraft: ReportDraft = {
  name: '', description: '', domain: '',
  filters: [], columns: [], group_by: null, sort_by: null,
  sort_direction: 'DESC', limit: 1000,
};

const DOMAINS = [
  { id: 'orders',    label: 'Orders',    description: 'Order records with line items, customer, and status' },
  { id: 'returns',   label: 'Returns',   description: 'Return requests with QC, refund status' },
  { id: 'inventory', label: 'Inventory', description: 'Stock levels, movements, reorder points' },
  { id: 'customers', label: 'Customers', description: 'Customer profiles, LTV, loyalty' },
  { id: 'finance',   label: 'Finance',   description: 'Invoices, reconciliation, settlements, taxes' },
  { id: 'vendors',   label: 'Vendors',   description: 'Vendor PO, GRN, invoice matching' },
  { id: 'logistics', label: 'Logistics', description: 'Shipments, NDRs, carrier performance' },
];

const STEPS = ['Domain & Name', 'Filters', 'Columns', 'Review'] as const;

export default function ReportBuilderModal({
  report, onClose, onSaved,
}: {
  report: any | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { success, error: showError } = useToast();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<ReportDraft>(report ? { ...report } : { ...emptyDraft });
  const [saving, setSaving] = useState(false);
  const [previewRows, setPreviewRows] = useState<any[] | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const canAdvance = () => {
    if (step === 0) return draft.name.trim() && draft.domain;
    if (step === 1) return true;  // Filters optional
    if (step === 2) return draft.columns.length > 0;
    return true;
  };

  const runPreview = async () => {
    setPreviewLoading(true);
    try {
      const res: any = await api.reports.run(report?.id ?? 'preview', {
        domain: draft.domain,
        filters: draft.filters,
        columns: draft.columns,
        limit: 10,  // Preview only
      });
      setPreviewRows(res.rows ?? []);
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Preview failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      if (report) {
        await api.reports.updateTemplate(report.id, draft);
        success('Report updated');
      } else {
        await api.reports.createTemplate(draft);
        success('Report created');
      }
      onSaved();
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 59 }} onClick={onClose} />
      <div style={{
        position: 'fixed', top: '40px', left: '50%', transform: 'translateX(-50%)',
        width: '860px', maxWidth: 'calc(100vw - 40px)',
        maxHeight: 'calc(100vh - 80px)',
        background: 'var(--bg)', borderRadius: '12px', zIndex: 60,
        display: 'flex', flexDirection: 'column',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      }}>
        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>
              {report ? 'Edit Report' : 'New Report'}
            </h2>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Step {step + 1} of {STEPS.length}: {STEPS[step]}
            </p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer' }}>×</button>
        </div>

        {/* Stepper */}
        <div style={{ padding: '12px 24px', borderBottom: '1px solid var(--cream3)', display: 'flex', alignItems: 'center' }}>
          {STEPS.map((s, i) => (
            <div key={s} style={{ display: 'flex', alignItems: 'center', flex: 1 }}>
              <div style={{
                width: '24px', height: '24px', borderRadius: '50%',
                background: i <= step ? 'var(--purple)' : 'var(--cream2)',
                color: i <= step ? '#fff' : 'var(--text-muted)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '11px', fontWeight: 700,
              }}>{i + 1}</div>
              <div style={{ marginLeft: '8px', fontSize: '12px', fontWeight: 600,
                color: i === step ? 'var(--text-primary)' : 'var(--text-muted)' }}>{s}</div>
              {i < STEPS.length - 1 && (
                <div style={{ flex: 1, height: '2px', background: i < step ? 'var(--purple)' : 'var(--cream2)', margin: '0 12px' }} />
              )}
            </div>
          ))}
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
          {step === 0 && <StepDomain draft={draft} onChange={setDraft} />}
          {step === 1 && <StepFilters draft={draft} onChange={setDraft} />}
          {step === 2 && <StepColumns draft={draft} onChange={setDraft} />}
          {step === 3 && <StepReview draft={draft} previewRows={previewRows} previewLoading={previewLoading} onPreview={runPreview} />}
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--cream3)',
          display: 'flex', justifyContent: 'space-between' }}>
          <button onClick={() => step > 0 ? setStep(step - 1) : onClose()}
            style={{ padding: '9px 16px', background: 'var(--bg)', border: '1px solid var(--cream3)',
              borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
          >{step === 0 ? 'Cancel' : '← Back'}</button>

          {step === STEPS.length - 1 ? (
            <button onClick={save} disabled={!canAdvance() || saving}
              style={{ padding: '9px 20px', background: 'var(--purple)', color: '#fff',
                border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
                cursor: (!canAdvance() || saving) ? 'not-allowed' : 'pointer',
                opacity: (!canAdvance() || saving) ? 0.6 : 1 }}
            >{saving ? 'Saving...' : (report ? 'Update Report' : 'Create Report')}</button>
          ) : (
            <button onClick={() => setStep(step + 1)} disabled={!canAdvance()}
              style={{ padding: '9px 20px', background: 'var(--purple)', color: '#fff',
                border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
                cursor: canAdvance() ? 'pointer' : 'not-allowed', opacity: canAdvance() ? 1 : 0.6 }}
            >Next →</button>
          )}
        </div>
      </div>
    </>
  );
}

// ─── Step 1: Domain & Name ────────────────────────────────────

function StepDomain({ draft, onChange }: { draft: ReportDraft; onChange: (d: ReportDraft) => void }) {
  return (
    <div>
      <Field label="Report Name *">
        <input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })}
          placeholder="e.g. Weekly Sales by Channel" style={inputStyle()} />
      </Field>
      <Field label="Description">
        <textarea value={draft.description} onChange={(e) => onChange({ ...draft, description: e.target.value })}
          placeholder="What does this report show?" rows={2}
          style={{ ...inputStyle(), fontFamily: 'var(--font)' }} />
      </Field>
      
      <Field label="Domain *">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          {DOMAINS.map(d => {
            const selected = draft.domain === d.id;
            return (
              <button key={d.id}
                onClick={() => onChange({ ...draft, domain: d.id, columns: [], filters: [] })}
                style={{
                  textAlign: 'left', padding: '12px 14px',
                  background: selected ? 'rgba(200,64,10,0.08)' : '#fff',
                  border: `1.5px solid ${selected ? 'var(--purple)' : 'var(--cream3)'}`,
                  borderRadius: '10px', cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '3px',
                  color: selected ? 'var(--purple)' : 'var(--text-primary)' }}>{d.label}</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  {d.description}
                </div>
              </button>
            );
          })}
        </div>
      </Field>
    </div>
  );
}

// ─── Step 2: Filters ──────────────────────────────────────────

function StepFilters({ draft, onChange }: { draft: ReportDraft; onChange: (d: ReportDraft) => void }) {
  return (
    <div>
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
        Narrow your report with filters. Leave empty to include all records.
      </p>
      <FilterBuilder draft={draft} onChange={onChange} />
    </div>
  );
}

function FilterBuilder({ draft, onChange }: { draft: ReportDraft; onChange: (d: ReportDraft) => void }) {
  const addFilter = () => {
    onChange({
      ...draft,
      filters: [...draft.filters, { field: '', operator: 'equals', value: '' }],
    });
  };

  const updateFilter = (idx: number, patch: Partial<typeof draft.filters[0]>) => {
    const filters = draft.filters.map((f, i) => i === idx ? { ...f, ...patch } : f);
    onChange({ ...draft, filters });
  };

  const removeFilter = (idx: number) => {
    onChange({ ...draft, filters: draft.filters.filter((_, i) => i !== idx) });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {draft.filters.length === 0 && (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', background: 'var(--cream2)', borderRadius: '8px' }}>
          No filters applied — all records will be included
        </div>
      )}
      {draft.filters.map((f, idx) => (
        <div key={idx} style={{ display: 'flex', gap: '8px', alignItems: 'center', padding: '12px', background: 'var(--cream2)', borderRadius: '8px' }}>
          <input
            placeholder="Field (e.g. status)"
            value={f.field}
            onChange={(e) => updateFilter(idx, { field: e.target.value })}
            style={{ ...inputStyle(), flex: 1 }}
          />
          <select
            value={f.operator}
            onChange={(e) => updateFilter(idx, { operator: e.target.value })}
            style={{ ...inputStyle(), width: '120px' }}
          >
            <option value="equals">equals</option>
            <option value="not_equals">not equals</option>
            <option value="contains">contains</option>
            <option value="gt">greater than</option>
            <option value="lt">less than</option>
          </select>
          <input
            placeholder="Value"
            value={f.value}
            onChange={(e) => updateFilter(idx, { value: e.target.value })}
            style={{ ...inputStyle(), flex: 1 }}
          />
          <button onClick={() => removeFilter(idx)} style={{ color: 'var(--red)', fontSize: '18px', cursor: 'pointer', background: 'none', border: 'none' }}>×</button>
        </div>
      ))}
      <button onClick={addFilter} style={{ padding: '8px 16px', background: 'var(--bg)', border: '1px solid var(--cream3)', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', alignSelf: 'flex-start' }}>
        + Add Filter
      </button>
    </div>
  );
}

// ─── Step 3: Columns ──────────────────────────────────────────

const DOMAIN_COLUMNS: Record<string, Array<{ key: string; label: string; type: string }>> = {
  orders: [
    { key: 'order_number',        label: 'Order Number',        type: 'text' },
    { key: 'created_at',          label: 'Created At',          type: 'datetime' },
    { key: 'customer_name',       label: 'Customer Name',       type: 'text' },
    { key: 'customer_phone',      label: 'Customer Phone',      type: 'text' },
    { key: 'channel',             label: 'Channel',             type: 'text' },
    { key: 'status',              label: 'Status',              type: 'text' },
    { key: 'payment_method',      label: 'Payment Method',      type: 'text' },
    { key: 'grand_total_paise',   label: 'Grand Total (₹)',     type: 'currency' },
    { key: 'items_count',         label: 'Items Count',         type: 'number' },
    { key: 'shipping_pincode',    label: 'Shipping Pincode',    type: 'text' },
    { key: 'shipping_state',      label: 'Shipping State',      type: 'text' },
    { key: 'ai_risk_score',       label: 'AI Risk Score',       type: 'number' },
    { key: 'priority',            label: 'Priority',            type: 'text' },
  ],
  returns: [
    { key: 'return_number',       label: 'Return Number',       type: 'text' },
    { key: 'order_number',        label: 'Order Number',        type: 'text' },
    { key: 'created_at',          label: 'Created At',          type: 'datetime' },
    { key: 'customer_name',       label: 'Customer Name',       type: 'text' },
    { key: 'status',              label: 'Status',              type: 'text' },
    { key: 'reason',              label: 'Reason',              type: 'text' },
    { key: 'qc_grade',            label: 'QC Grade',            type: 'text' },
    { key: 'refund_amount_paise', label: 'Refund Amount (₹)',   type: 'currency' },
  ],
  inventory: [
    { key: 'sku',                 label: 'SKU',                 type: 'text' },
    { key: 'product_name',        label: 'Product Name',        type: 'text' },
    { key: 'quantity_available',  label: 'Qty Available',       type: 'number' },
    { key: 'quantity_reserved',   label: 'Qty Reserved',        type: 'number' },
    { key: 'reorder_point',       label: 'Reorder Point',       type: 'number' },
    { key: 'warehouse',           label: 'Warehouse',           type: 'text' },
  ],
  customers: [
    { key: 'name',                label: 'Name',                type: 'text' },
    { key: 'email',               label: 'Email',               type: 'text' },
    { key: 'phone',               label: 'Phone',               type: 'text' },
    { key: 'ltv_paise',           label: 'Lifetime Value',      type: 'currency' },
    { key: 'order_count',         label: 'Order Count',         type: 'number' },
    { key: 'loyalty_tier',        label: 'Loyalty Tier',        type: 'text' },
  ],
  finance: [
    { key: 'invoice_number',      label: 'Invoice Number',      type: 'text' },
    { key: 'order_number',        label: 'Order Number',        type: 'text' },
    { key: 'amount_paise',        label: 'Amount (₹)',          type: 'currency' },
    { key: 'status',              label: 'Status',              type: 'text' },
    { key: 'settlement_status',   label: 'Settlement Status',   type: 'text' },
    { key: 'created_at',          label: 'Created At',          type: 'datetime' },
  ],
};

function StepColumns({ draft, onChange }: { draft: ReportDraft; onChange: (d: ReportDraft) => void }) {
  const available = DOMAIN_COLUMNS[draft.domain] ?? [];
  const selected = draft.columns;

  const toggle = (key: string) => {
    onChange({
      ...draft,
      columns: selected.includes(key)
        ? selected.filter((c: string) => c !== key)
        : [...selected, key],
    });
  };

  const moveUp = (idx: number) => {
    if (idx === 0) return;
    const cols = [...selected];
    [cols[idx], cols[idx - 1]] = [cols[idx - 1], cols[idx]];
    onChange({ ...draft, columns: cols });
  };

  const moveDown = (idx: number) => {
    if (idx === selected.length - 1) return;
    const cols = [...selected];
    [cols[idx], cols[idx + 1]] = [cols[idx + 1], cols[idx]];
    onChange({ ...draft, columns: cols });
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
      {/* Available */}
      <div>
        <h4 style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
          color: 'var(--text-muted)', marginBottom: '8px' }}>Available Fields</h4>
        <div style={{ border: '1px solid var(--cream3)', borderRadius: '8px', maxHeight: '400px', overflowY: 'auto' }}>
          {available.filter(c => !selected.includes(c.key)).map(c => (
            <div key={c.key} onClick={() => toggle(c.key)}
              style={{ padding: '8px 12px', cursor: 'pointer',
                borderBottom: '1px solid rgba(0,0,0,0.04)', fontSize: '12px',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--cream2)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              <span>{c.label}</span>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>+ Add</span>
            </div>
          ))}
        </div>
      </div>

      {/* Selected (ordered) */}
      <div>
        <h4 style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
          color: 'var(--text-muted)', marginBottom: '8px' }}>
          Selected Columns ({selected.length})
        </h4>
        <div style={{ border: '1px solid var(--cream3)', borderRadius: '8px', maxHeight: '400px', overflowY: 'auto' }}>
          {selected.length === 0 ? (
            <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
              Click fields on the left to add columns
            </div>
          ) : (
            selected.map((key: string, idx: number) => {
              const field = available.find(c => c.key === key);
              return (
                <div key={key} style={{
                  padding: '8px 12px', borderBottom: '1px solid rgba(0,0,0,0.04)',
                  fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px',
                }}>
                  <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--mono)', fontSize: '10px', minWidth: '18px' }}>
                    {idx + 1}.
                  </span>
                  <span style={{ flex: 1 }}>{field?.label ?? key}</span>
                  <button onClick={() => moveUp(idx)} disabled={idx === 0}
                    style={reorderBtn(idx === 0)}>↑</button>
                  <button onClick={() => moveDown(idx)} disabled={idx === selected.length - 1}
                    style={reorderBtn(idx === selected.length - 1)}>↓</button>
                  <button onClick={() => toggle(key)}
                    style={{ ...reorderBtn(false), color: 'var(--red)' }}>×</button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Step 4: Review ───────────────────────────────────────────

function StepReview({ draft, previewRows, previewLoading, onPreview }: { draft: ReportDraft; previewRows: any[] | null; previewLoading: boolean; onPreview: () => void }) {
  return (
    <div>
      {/* Summary */}
      <div style={{ marginBottom: '20px', padding: '14px', background: 'var(--cream2)', borderRadius: '8px', fontSize: '12px' }}>
        <div><strong>Name:</strong> {draft.name}</div>
        <div><strong>Domain:</strong> {draft.domain}</div>
        <div><strong>Filters:</strong> {draft.filters.length === 0 ? 'None' : `${draft.filters.length} filter(s)`}</div>
        <div><strong>Columns:</strong> {draft.columns.length} selected</div>
      </div>

      <div style={{ marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h4 style={{ fontSize: '13px', fontWeight: 700 }}>Preview (first 10 rows)</h4>
        <button onClick={onPreview} disabled={previewLoading}
          style={{ padding: '7px 14px', background: 'var(--blue)', color: '#fff',
            border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
            cursor: previewLoading ? 'not-allowed' : 'pointer', opacity: previewLoading ? 0.6 : 1 }}
        >{previewLoading ? 'Running...' : '▶ Run Preview'}</button>
      </div>

      {previewRows === null ? (
        <div style={{ padding: '24px', background: 'var(--cream2)', borderRadius: '8px',
          textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
          Click &quot;Run Preview&quot; to test your report
        </div>
      ) : previewRows.length === 0 ? (
        <div style={{ padding: '24px', background: 'var(--cream2)', borderRadius: '8px',
          textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
          No matching rows
        </div>
      ) : (
        <div style={{ border: '1px solid var(--cream3)', borderRadius: '8px', overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
            <thead>
              <tr style={{ background: 'var(--cream2)' }}>
                {draft.columns.map((c: string) => (
                  <th key={c} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700 }}>
                    {c.replace(/_/g, ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row, i) => (
                <tr key={i} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                  {draft.columns.map((c: string) => (
                    <td key={c} style={{ padding: '8px 10px', fontFamily: c.endsWith('_paise') || c.includes('_id') ? 'var(--mono)' : 'var(--font)' }}>
                      {row[c] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────

const inputStyle = () => ({
  width: '100%', padding: '9px 12px',
  border: '1px solid var(--cream3)', borderRadius: '6px',
  fontSize: '13px', fontFamily: 'var(--font)', outline: 'none', background: 'var(--bg)',
});

const reorderBtn = (disabled: boolean) => ({
  padding: '3px 7px', background: 'var(--bg)',
  border: '1px solid var(--cream3)', borderRadius: '3px',
  fontSize: '11px', cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.4 : 1,
});

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '14px' }}>
      <label style={{
        display: 'block', fontSize: '11px', fontWeight: 700,
        color: 'var(--text-muted)', textTransform: 'uppercase',
        letterSpacing: '0.06em', marginBottom: '5px',
      }}>{label}</label>
      {children}
    </div>
  );
}
