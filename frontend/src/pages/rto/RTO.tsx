import { useEffect, useState, useCallback } from 'react';
import { rto as rtoApi } from '../../services/api';

// ─── Types ───────────────────────────────────────────────────────

interface RTORecord {
  id: string;
  order: string;
  order_number: string;
  awb_number: string;
  carrier_code: string;
  reason: string;
  reason_detail: string;
  status: string;
  initiated_at: string;
  picked_up_at: string | null;
  delivered_at: string | null;
  restocked_at: string | null;
  refund_issued: boolean;
  refund_amount_paise: number;
  ndr_attempt_count: number;
  qc_notes: string;
}

interface RTOSummary {
  counts: Record<string, number>;
  total: number;
}

// ─── Constants ───────────────────────────────────────────────────

const STATUS_LABELS: Record<string, string> = {
  INITIATED: 'Initiated',
  PICKED_UP: 'Picked Up',
  IN_TRANSIT: 'In Transit',
  DELIVERED: 'Delivered to Warehouse',
  QC_PENDING: 'QC Pending',
  RESTOCKED: 'Restocked',
  DAMAGED: 'Damaged',
  LOST: 'Lost in Transit',
};

const STATUS_COLORS: Record<string, string> = {
  INITIATED: '#f59e0b',
  PICKED_UP: '#3b82f6',
  IN_TRANSIT: '#14b8a6',
  DELIVERED: '#10b981',
  QC_PENDING: '#f97316',
  RESTOCKED: '#22c55e',
  DAMAGED: '#ef4444',
  LOST: '#6b7280',
};

const REASON_LABELS: Record<string, string> = {
  CUSTOMER_REFUSED: 'Customer Refused',
  ADDRESS_NOT_FOUND: 'Address Not Found',
  CUSTOMER_UNAVAILABLE: 'Customer Unavailable',
  FAKE_ATTEMPT: 'Fake Delivery Attempt',
  COD_NOT_READY: 'COD Not Ready',
  OTHER: 'Other',
};

// The natural next status after each current status
const NEXT_STATUS: Record<string, string> = {
  INITIATED: 'PICKED_UP',
  PICKED_UP: 'IN_TRANSIT',
  IN_TRANSIT: 'DELIVERED',
  DELIVERED: 'QC_PENDING',
  QC_PENDING: 'RESTOCKED',
};

// ─── Summary Cards ───────────────────────────────────────────────

function SummaryCards({ summary }: { summary: RTOSummary | null }) {
  if (!summary) return null;
  const highlighted = ['INITIATED', 'IN_TRANSIT', 'QC_PENDING', 'RESTOCKED'];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 24 }}>
      <div style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: '16px 20px',
      }}>
        <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)' }}>
          {summary.total}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>Total RTOs</div>
      </div>
      {highlighted.map((s) => (
        <div key={s} style={{
          background: 'var(--surface)',
          border: `1px solid ${STATUS_COLORS[s]}40`,
          borderLeft: `3px solid ${STATUS_COLORS[s]}`,
          borderRadius: 8,
          padding: '16px 20px',
        }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: STATUS_COLORS[s] }}>
            {summary.counts[s] ?? 0}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
            {STATUS_LABELS[s]}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  return (
    <span style={{
      display: 'inline-block',
      padding: '2px 10px',
      borderRadius: 12,
      fontSize: 12,
      fontWeight: 600,
      background: `${STATUS_COLORS[status] ?? '#6b7280'}20`,
      color: STATUS_COLORS[status] ?? '#6b7280',
    }}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

// ─── Filter Bar ───────────────────────────────────────────────────

interface Filters {
  status: string;
  date_from: string;
  date_to: string;
}

function FilterBar({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  return (
    <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
      <select
        value={filters.status}
        onChange={(e) => onChange({ ...filters, status: e.target.value })}
        style={{
          padding: '8px 12px',
          border: '1px solid var(--border)',
          borderRadius: 6,
          background: 'var(--surface)',
          color: 'var(--text-primary)',
          fontSize: 14,
          cursor: 'pointer',
        }}
      >
        <option value="">All Statuses</option>
        {Object.entries(STATUS_LABELS).map(([val, label]) => (
          <option key={val} value={val}>{label}</option>
        ))}
      </select>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>From:</label>
        <input
          type="date"
          value={filters.date_from}
          onChange={(e) => onChange({ ...filters, date_from: e.target.value })}
          style={{
            padding: '7px 10px',
            border: '1px solid var(--border)',
            borderRadius: 6,
            background: 'var(--surface)',
            color: 'var(--text-primary)',
            fontSize: 14,
          }}
        />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>To:</label>
        <input
          type="date"
          value={filters.date_to}
          onChange={(e) => onChange({ ...filters, date_to: e.target.value })}
          style={{
            padding: '7px 10px',
            border: '1px solid var(--border)',
            borderRadius: 6,
            background: 'var(--surface)',
            color: 'var(--text-primary)',
            fontSize: 14,
          }}
        />
      </div>
      {(filters.status || filters.date_from || filters.date_to) && (
        <button
          onClick={() => onChange({ status: '', date_from: '', date_to: '' })}
          style={{
            padding: '7px 14px',
            border: '1px solid var(--border)',
            borderRadius: 6,
            background: 'transparent',
            color: 'var(--text-secondary)',
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          Clear
        </button>
      )}
    </div>
  );
}

// ─── RTO Table ────────────────────────────────────────────────────

function RTOTable({
  records,
  onStatusUpdate,
  updating,
}: {
  records: RTORecord[];
  onStatusUpdate: (id: string, newStatus: string) => void;
  updating: string | null;
}) {
  if (records.length === 0) {
    return (
      <div style={{
        textAlign: 'center',
        padding: '60px 20px',
        color: 'var(--text-secondary)',
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 8,
      }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>&#8635;</div>
        <div style={{ fontSize: 16, fontWeight: 600 }}>No RTO records found</div>
        <div style={{ fontSize: 14, marginTop: 6 }}>Adjust filters or check back later.</div>
      </div>
    );
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr style={{ borderBottom: '2px solid var(--border)' }}>
            {['Order', 'AWB / Carrier', 'Reason', 'Status', 'Initiated', 'Action'].map((h) => (
              <th key={h} style={{
                padding: '10px 14px',
                textAlign: 'left',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                fontSize: 12,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {records.map((rec) => {
            const nextStatus = NEXT_STATUS[rec.status];
            const isUpdating = updating === rec.id;
            return (
              <tr key={rec.id} style={{
                borderBottom: '1px solid var(--border)',
                transition: 'background 0.15s',
              }}>
                <td style={{ padding: '12px 14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {rec.order_number}
                </td>
                <td style={{ padding: '12px 14px', color: 'var(--text-secondary)' }}>
                  <div>{rec.awb_number || '—'}</div>
                  {rec.carrier_code && (
                    <div style={{ fontSize: 12, marginTop: 2 }}>{rec.carrier_code}</div>
                  )}
                </td>
                <td style={{ padding: '12px 14px', color: 'var(--text-secondary)' }}>
                  {REASON_LABELS[rec.reason] ?? rec.reason}
                </td>
                <td style={{ padding: '12px 14px' }}>
                  <StatusBadge status={rec.status} />
                </td>
                <td style={{ padding: '12px 14px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                  {new Date(rec.initiated_at).toLocaleDateString('en-IN', {
                    day: '2-digit', month: 'short', year: 'numeric',
                  })}
                </td>
                <td style={{ padding: '12px 14px' }}>
                  {nextStatus ? (
                    <button
                      disabled={isUpdating}
                      onClick={() => onStatusUpdate(rec.id, nextStatus)}
                      style={{
                        padding: '6px 14px',
                        background: isUpdating ? 'var(--border)' : 'var(--purple, #C8400A)',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: isUpdating ? 'not-allowed' : 'pointer',
                        opacity: isUpdating ? 0.6 : 1,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {isUpdating ? 'Updating...' : `Mark ${STATUS_LABELS[nextStatus]}`}
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Terminal</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Main RTO Page ────────────────────────────────────────────────

export default function RTO() {
  const [records, setRecords] = useState<RTORecord[]>([]);
  const [summary, setSummary] = useState<RTOSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>({ status: '', date_from: '', date_to: '' });

  const fetchData = useCallback(async (currentFilters: Filters) => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { ordering: '-initiated_at' };
      if (currentFilters.status) params.status = currentFilters.status;
      if (currentFilters.date_from) params.date_from = currentFilters.date_from;
      if (currentFilters.date_to) params.date_to = currentFilters.date_to;

      const [listRes, summaryRes] = await Promise.all([
        rtoApi.list(params),
        rtoApi.summary(),
      ]);

      const items = (listRes as any)?.results ?? listRes ?? [];
      setRecords(Array.isArray(items) ? items : []);
      setSummary(summaryRes as RTOSummary);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load RTO records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(filters);
  }, [fetchData, filters]);

  const handleStatusUpdate = async (id: string, newStatus: string) => {
    setUpdating(id);
    try {
      await rtoApi.updateStatus(id, { status: newStatus });
      await fetchData(filters);
    } catch (err: any) {
      setError(err?.response?.data?.error ?? err?.message ?? 'Status update failed');
    } finally {
      setUpdating(null);
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: 1400, margin: '0 auto' }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
          RTO Management
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4 }}>
          Track and manage Return-To-Origin shipments for failed deliveries.
        </p>
      </div>

      <SummaryCards summary={summary} />

      <div style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 10,
        padding: 20,
      }}>
        <FilterBar filters={filters} onChange={setFilters} />

        {error && (
          <div style={{
            padding: '12px 16px',
            background: '#fef2f2',
            border: '1px solid #fca5a5',
            borderRadius: 6,
            color: '#b91c1c',
            fontSize: 14,
            marginBottom: 16,
          }}>
            {error}
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-secondary)' }}>
            Loading RTO records...
          </div>
        ) : (
          <RTOTable
            records={records}
            onStatusUpdate={handleStatusUpdate}
            updating={updating}
          />
        )}
      </div>
    </div>
  );
}
