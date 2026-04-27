import { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Types ─────────────────────────────────────────────────────────────────────

type SyncDirection = 'PUSH' | 'PULL' | 'BOTH';
type SyncStatus = 'RUNNING' | 'SUCCESS' | 'PARTIAL' | 'FAILED';

interface SyncLog {
  id: string;
  platform: string;
  direction: SyncDirection;
  status: SyncStatus;
  started_at: string;
  completed_at: string | null;
  total_items: number;
  success_count: number;
  error_count: number;
  error_details: any;
}

interface PlatformConfig {
  key: string;
  label: string;
  emoji: string;
}

const PLATFORMS: PlatformConfig[] = [
  { key: 'SHOPIFY', label: 'Shopify', emoji: '🛍️' },
  { key: 'AMAZON_IN', label: 'Amazon India', emoji: '📦' },
  { key: 'FLIPKART', label: 'Flipkart', emoji: '🔄' },
];

const PAGE_SIZE = 20;

// ─── Inject keyframe styles once ──────────────────────────────────────────────

function ensureStyles() {
  const STYLE_ID = 'marketplace-sync-keyframes';
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = `
    @keyframes syncPulseBorder {
      0%, 100% { box-shadow: 0 0 0 0 rgba(200,64,10,0.4); }
      50% { box-shadow: 0 0 0 4px rgba(200,64,10,0); }
    }
    @keyframes syncDotPulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.3; }
    }
  `;
  document.head.appendChild(el);
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
}

function calcDuration(started: string, completed: string | null): string {
  if (!completed) return 'In progress';
  const ms = new Date(completed).getTime() - new Date(started).getTime();
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

function StatusBadge({ status }: { status: SyncStatus | null }) {
  if (!status) {
    return (
      <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: 'rgba(0,0,0,0.06)', color: '#888' }}>
        Never synced
      </span>
    );
  }

  const cfg: Record<SyncStatus, { bg: string; color: string; label: string }> = {
    RUNNING: { bg: 'rgba(59,130,246,0.12)', color: '#2563eb', label: 'Running' },
    SUCCESS: { bg: 'rgba(34,197,94,0.12)', color: '#16a34a', label: 'Success' },
    PARTIAL: { bg: 'rgba(245,158,11,0.12)', color: '#d97706', label: 'Partial' },
    FAILED:  { bg: 'rgba(239,68,68,0.12)',  color: '#dc2626', label: 'Failed'  },
  };
  const c = cfg[status];

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '20px', background: c.bg, color: c.color }}>
      {status === 'RUNNING' ? (
        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: c.color, display: 'inline-block', animation: 'syncDotPulse 1s ease-in-out infinite' }} />
      ) : (
        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: c.color, display: 'inline-block' }} />
      )}
      {c.label}
    </span>
  );
}

// ─── Platform Card ─────────────────────────────────────────────────────────────

function PlatformCard({
  platform,
  latestLog,
  syncingDir,
  onSync,
}: {
  platform: PlatformConfig;
  latestLog: SyncLog | null;
  syncingDir: SyncDirection | null;
  onSync: (platform: string, direction: SyncDirection) => void;
}) {
  const isRunning = latestLog?.status === 'RUNNING';
  const isSyncing = syncingDir !== null;

  const cardBorderStyle = isRunning
    ? { border: '2px solid var(--purple)', animation: 'syncPulseBorder 1.5s ease-in-out infinite' }
    : { border: '1px solid #e8e4f0' };

  const btnBase: React.CSSProperties = {
    height: '32px',
    borderRadius: '8px',
    fontSize: '13px',
    fontWeight: 600,
    cursor: isSyncing ? 'not-allowed' : 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '4px',
    padding: '0 12px',
    opacity: isSyncing ? 0.6 : 1,
    transition: 'opacity 0.15s',
  };

  const btnOutline: React.CSSProperties = {
    ...btnBase,
    background: 'var(--bg)',
    color: 'var(--purple)',
    border: '1px solid var(--purple)',
  };

  const btnSolid: React.CSSProperties = {
    ...btnBase,
    background: 'var(--purple)',
    color: '#fff',
    border: 'none',
  };

  return (
    <div style={{
      background: 'var(--bg)',
      borderRadius: '12px',
      padding: '20px',
      display: 'flex',
      flexDirection: 'column',
      gap: '14px',
      ...cardBorderStyle,
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '22px' }}>{platform.emoji}</span>
          <span style={{ fontWeight: 700, fontSize: '15px' }}>{platform.label}</span>
        </div>
        <StatusBadge status={latestLog?.status ?? null} />
      </div>

      {/* Stats */}
      <div style={{ fontSize: '12px', color: '#666', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div>
          Last synced: <span style={{ fontWeight: 600, color: '#333' }}>{formatDateTime(latestLog?.completed_at ?? latestLog?.started_at ?? null)}</span>
        </div>
        {latestLog && (
          <div style={{ display: 'flex', gap: '10px', marginTop: '2px' }}>
            <span style={{ color: '#16a34a', fontWeight: 600 }}>↑↓ {latestLog.success_count} synced</span>
            <span style={{ color: '#dc2626', fontWeight: 600 }}>✗ {latestLog.error_count} errors</span>
          </div>
        )}
      </div>

      {/* Buttons */}
      {isSyncing ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '6px 0', color: 'var(--purple)', fontSize: '13px', fontWeight: 600 }}>
          <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} />
          Queuing {syncingDir?.toLowerCase()}...
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button style={btnOutline} onClick={() => onSync(platform.key, 'PUSH')}>Push →</button>
          <button style={btnOutline} onClick={() => onSync(platform.key, 'PULL')}>← Pull</button>
          <button style={btnSolid} onClick={() => onSync(platform.key, 'BOTH')}>⟳ Both</button>
        </div>
      )}
    </div>
  );
}

// ─── Sync History Table ────────────────────────────────────────────────────────

function SyncHistoryTable({
  logs,
  loading,
  page,
  totalCount,
  platformFilter,
  onPageChange,
  onPlatformFilter,
}: {
  logs: SyncLog[];
  loading: boolean;
  page: number;
  totalCount: number;
  platformFilter: string;
  onPageChange: (p: number) => void;
  onPlatformFilter: (v: string) => void;
}) {
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const th: React.CSSProperties = {
    padding: '11px 14px',
    textAlign: 'left',
    fontSize: '11px',
    fontWeight: 600,
    textTransform: 'uppercase',
    color: 'var(--text-muted, #888)',
    background: 'var(--cream2, #f7f5ff)',
    whiteSpace: 'nowrap',
  };
  const td: React.CSSProperties = {
    padding: '11px 14px',
    fontSize: '13px',
    borderBottom: '1px solid rgba(0,0,0,0.04)',
    verticalAlign: 'top',
  };

  const platformLabel = (key: string) => PLATFORMS.find(p => p.key === key)?.label ?? key;

  return (
    <div style={{ background: 'var(--bg)', borderRadius: '12px', border: '1px solid #e8e4f0', overflow: 'hidden' }}>
      {/* Table controls */}
      <div style={{ padding: '14px 16px', borderBottom: '1px solid #e8e4f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700, fontSize: '14px' }}>Sync History</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, color: '#666' }}>Platform:</label>
          <select
            value={platformFilter}
            onChange={e => { onPlatformFilter(e.target.value); onPageChange(1); }}
            style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #e8e4f0', fontSize: '13px', cursor: 'pointer', background: 'var(--bg)' }}
          >
            <option value="">All</option>
            {PLATFORMS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </div>
      </div>

      {/* Table */}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['Platform', 'Direction', 'Status', 'Started', 'Duration', 'Items', 'Successes', 'Errors'].map(h => (
                <th key={h} style={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '48px' }}>
                  <Loader2 size={20} style={{ color: 'var(--purple)', animation: 'spin 1s linear infinite' }} />
                </td>
              </tr>
            )}
            {!loading && logs.length === 0 && (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '48px', color: '#888' }}>
                  No sync history found
                </td>
              </tr>
            )}
            {!loading && logs.map(log => {
              const isExpanded = expandedRow === log.id;
              const hasErrors = log.error_count > 0 && log.error_details;
              return (
                <>
                  <tr
                    key={log.id}
                    onClick={() => hasErrors && setExpandedRow(isExpanded ? null : log.id)}
                    style={{ cursor: hasErrors ? 'pointer' : 'default', background: isExpanded ? 'rgba(200,64,10,0.03)' : 'transparent' }}
                  >
                    <td style={td}>
                      <span style={{ fontWeight: 600 }}>
                        {PLATFORMS.find(p => p.key === log.platform)?.emoji ?? ''} {platformLabel(log.platform)}
                      </span>
                    </td>
                    <td style={td}>
                      <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'rgba(59,130,246,0.1)', color: '#2563eb' }}>
                        {log.direction}
                      </span>
                    </td>
                    <td style={td}><StatusBadge status={log.status} /></td>
                    <td style={{ ...td, fontSize: '12px', color: '#666' }}>{formatDateTime(log.started_at)}</td>
                    <td style={{ ...td, fontSize: '12px', fontFamily: 'monospace' }}>{calcDuration(log.started_at, log.completed_at)}</td>
                    <td style={{ ...td, fontFamily: 'monospace', fontWeight: 600 }}>{log.total_items ?? '—'}</td>
                    <td style={{ ...td, fontFamily: 'monospace', color: '#16a34a', fontWeight: 600 }}>{log.success_count}</td>
                    <td style={{ ...td, fontFamily: 'monospace', color: log.error_count > 0 ? '#dc2626' : '#333', fontWeight: log.error_count > 0 ? 700 : 400 }}>
                      {log.error_count}
                      {hasErrors && <span style={{ marginLeft: '4px', fontSize: '10px', color: '#888' }}>{isExpanded ? '▲' : '▼'}</span>}
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr key={`${log.id}-detail`}>
                      <td colSpan={8} style={{ padding: '12px 16px', background: 'rgba(239,68,68,0.03)', borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                        <div style={{ fontWeight: 700, fontSize: '12px', marginBottom: '6px', color: '#dc2626' }}>Error Details</div>
                        <pre style={{ fontSize: '11px', fontFamily: 'monospace', background: 'var(--bg)', border: '1px solid #fca5a5', borderRadius: '6px', padding: '10px 12px', maxHeight: '200px', overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all', color: '#7f1d1d', margin: 0 }}>
                          {typeof log.error_details === 'string'
                            ? log.error_details
                            : JSON.stringify(log.error_details, null, 2)}
                        </pre>
                      </td>
                    </tr>
                  )}
                </>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ padding: '12px 16px', borderTop: '1px solid #e8e4f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px', color: '#666' }}>
          <span>Page {page} of {totalPages} ({totalCount} total)</span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #e8e4f0', background: 'var(--bg)', cursor: page <= 1 ? 'not-allowed' : 'pointer', opacity: page <= 1 ? 0.4 : 1, fontSize: '13px', fontWeight: 600 }}
            >
              Prev
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #e8e4f0', background: 'var(--bg)', cursor: page >= totalPages ? 'not-allowed' : 'pointer', opacity: page >= totalPages ? 0.4 : 1, fontSize: '13px', fontWeight: 600 }}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Panel ────────────────────────────────────────────────────────────────

export default function MarketplaceSyncPanel() {
  ensureStyles();

  const { success, error: toastError } = useToast();

  // Per-platform syncing direction state (null = idle)
  const [platformSyncing, setPlatformSyncing] = useState<Record<string, SyncDirection | null>>({});

  // Sync-all state
  const [syncingAll, setSyncingAll] = useState(false);

  // Latest log per platform (for card display)
  const [latestLogs, setLatestLogs] = useState<Record<string, SyncLog | null>>({});

  // History table state
  const [logs, setLogs] = useState<SyncLog[]>([]);
  const [logCount, setLogCount] = useState(0);
  const [logsLoading, setLogsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [platformFilter, setPlatformFilter] = useState('');

  // Auto-refresh interval ref
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Load latest log per platform for card display ────────────────────────────

  const loadLatestPerPlatform = useCallback(async () => {
    const results: Record<string, SyncLog | null> = {};
    await Promise.all(
      PLATFORMS.map(async (p) => {
        try {
          const data: any = await api.marketplace.getSyncLogs({ platform: p.key, page_size: 1 });
          const list: SyncLog[] = data?.results ?? data ?? [];
          results[p.key] = list[0] ?? null;
        } catch {
          results[p.key] = null;
        }
      })
    );
    setLatestLogs(results);
  }, []);

  // ── Load paginated history ───────────────────────────────────────────────────

  const loadLogs = useCallback(async (currentPage: number, pf: string) => {
    setLogsLoading(true);
    try {
      const params: any = { page: currentPage, page_size: PAGE_SIZE };
      if (pf) params.platform = pf;
      const data: any = await api.marketplace.getSyncLogs(params);
      setLogs(data?.results ?? []);
      setLogCount(data?.count ?? (data?.results?.length ?? 0));
    } catch {
      toastError('Failed to load sync logs');
    } finally {
      setLogsLoading(false);
    }
  }, [toastError]);

  // ── Initial load ─────────────────────────────────────────────────────────────

  useEffect(() => {
    loadLatestPerPlatform();
    loadLogs(1, '');
  }, [loadLatestPerPlatform, loadLogs]);

  // ── Auto-refresh when any log is RUNNING ────────────────────────────────────

  useEffect(() => {
    const hasRunning = logs.some(l => l.status === 'RUNNING') ||
      Object.values(latestLogs).some(l => l?.status === 'RUNNING');

    if (hasRunning) {
      if (!refreshTimerRef.current) {
        refreshTimerRef.current = setInterval(() => {
          loadLatestPerPlatform();
          loadLogs(page, platformFilter);
        }, 10000);
      }
    } else {
      if (refreshTimerRef.current) {
        clearInterval(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    }

    return () => {
      if (refreshTimerRef.current) {
        clearInterval(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [logs, latestLogs, page, platformFilter, loadLatestPerPlatform, loadLogs]);

  // ── Trigger sync for a single platform ──────────────────────────────────────

  const handleSync = useCallback(async (platformKey: string, direction: SyncDirection) => {
    setPlatformSyncing(prev => ({ ...prev, [platformKey]: direction }));
    try {
      await api.marketplace.syncPlatform(platformKey, direction);
      success(`${direction} sync queued for ${PLATFORMS.find(p => p.key === platformKey)?.label ?? platformKey}`);
      await loadLatestPerPlatform();
      await loadLogs(page, platformFilter);
    } catch {
      toastError(`Failed to trigger ${direction} sync`);
    } finally {
      setPlatformSyncing(prev => ({ ...prev, [platformKey]: null }));
    }
  }, [success, toastError, loadLatestPerPlatform, loadLogs, page, platformFilter]);

  // ── Trigger sync-all ────────────────────────────────────────────────────────

  const handleSyncAll = useCallback(async () => {
    setSyncingAll(true);
    try {
      await api.marketplace.syncAll();
      success('Sync-all queued for all platforms');
      await loadLatestPerPlatform();
      await loadLogs(1, platformFilter);
      setPage(1);
    } catch {
      toastError('Failed to trigger sync-all');
    } finally {
      setSyncingAll(false);
    }
  }, [success, toastError, loadLatestPerPlatform, loadLogs, platformFilter]);

  // ── Page/filter change ───────────────────────────────────────────────────────

  const handlePageChange = useCallback((p: number) => {
    setPage(p);
    loadLogs(p, platformFilter);
  }, [loadLogs, platformFilter]);

  const handlePlatformFilter = useCallback((pf: string) => {
    setPlatformFilter(pf);
    setPage(1);
    loadLogs(1, pf);
  }, [loadLogs]);

  // ── Manual refresh ───────────────────────────────────────────────────────────

  const handleRefresh = useCallback(() => {
    loadLatestPerPlatform();
    loadLogs(page, platformFilter);
  }, [loadLatestPerPlatform, loadLogs, page, platformFilter]);

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Section header with refresh */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>Platform Sync</h3>
        <button
          onClick={handleRefresh}
          style={{ padding: '7px 12px', background: 'var(--bg)', border: '1px solid #e8e4f0', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', color: '#555', fontWeight: 600 }}
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {/* Platform cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
        {PLATFORMS.map(p => (
          <PlatformCard
            key={p.key}
            platform={p}
            latestLog={latestLogs[p.key] ?? null}
            syncingDir={platformSyncing[p.key] ?? null}
            onSync={handleSync}
          />
        ))}
      </div>

      {/* Sync-all bar */}
      <div style={{ background: 'var(--bg)', border: '1px solid #e8e4f0', borderRadius: '12px', padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: '14px' }}>Sync All Platforms</div>
          <div style={{ fontSize: '12px', color: '#888', marginTop: '2px' }}>Triggers a BOTH-direction sync across Shopify, Amazon India, and Flipkart</div>
        </div>
        <button
          onClick={handleSyncAll}
          disabled={syncingAll}
          style={{
            height: '36px',
            padding: '0 20px',
            background: syncingAll ? '#CC4E23' : 'var(--purple)',
            color: '#fff',
            border: 'none',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 700,
            cursor: syncingAll ? 'not-allowed' : 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            transition: 'background 0.15s',
            whiteSpace: 'nowrap',
          }}
        >
          {syncingAll ? (
            <><Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> Syncing all platforms...</>
          ) : (
            <>⟳ Sync All Platforms</>
          )}
        </button>
      </div>

      {/* Sync history */}
      <SyncHistoryTable
        logs={logs}
        loading={logsLoading}
        page={page}
        totalCount={logCount}
        platformFilter={platformFilter}
        onPageChange={handlePageChange}
        onPlatformFilter={handlePlatformFilter}
      />
    </div>
  );
}
