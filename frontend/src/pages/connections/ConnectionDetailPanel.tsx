import { useState, useEffect } from 'react';
import {
  X,
  Loader2,
  RefreshCw,
  Pause,
  Play,
  Unlink,
  Trash2,
  Activity,
  Clock,
  Webhook,
  ShoppingCart,
  Package,
  Users,
  AlertTriangle,
  CheckCircle2,
  Zap,
  BarChart3,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import { Badge } from '../../components/ui/Badge';

// ─── Types ─────────────────────────────────────────────────────────────────

interface SyncJob {
  id: string;
  sync_type: string;
  status: string;
  progress_pct: number;
  created_at: string;
  started_at?: string;
  completed_at?: string;
}

interface SyncStatus {
  connection_id: string;
  channel_code: string;
  connection_name: string;
  status: string;
  last_sync_at?: string;
  last_webhook_at?: string;
  health_status: {
    healthy?: boolean;
    status?: string;
    latency_ms?: number;
    checked_at?: string;
  };
  recent_jobs: SyncJob[];
  webhook_health: {
    success_rate_24h: number;
    recent_webhooks: any[];
  };
  push_health: {
    success_rate_24h: number;
    recent_pushes: any[];
  };
  entity_counts: {
    orders: number;
    products: number;
    customers: number;
    pending_syncs: number;
  };
}

interface Connection {
  id: string;
  channel_code: string;
  connection_name: string;
  status: 'ACTIVE' | 'PAUSED' | 'ERROR' | 'REAUTH_NEEDED';
  health_status?: {
    healthy?: boolean;
    status?: string;
    latency_ms?: number;
    checked_at?: string;
  };
  last_sync_at?: string;
  last_webhook_at?: string;
  webhook_endpoint_url?: string;
  created_at: string;
}

interface Channel {
  code: string;
  name: string;
  description: string;
  icon: string;
}

interface ConnectionDetailPanelProps {
  connection: Connection;
  channel: Channel;
  color: string;
  onClose: () => void;
  onUpdate: () => void;
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return 'Never';
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function statusBadgeVariant(status: string): 'green' | 'red' | 'amber' | 'default' {
  switch (status) {
    case 'ACTIVE': return 'green';
    case 'PAUSED': return 'amber';
    case 'ERROR':
    case 'REAUTH_NEEDED': return 'red';
    default: return 'default';
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case 'ACTIVE': return 'Active';
    case 'PAUSED': return 'Paused';
    case 'ERROR': return 'Error';
    case 'REAUTH_NEEDED': return 'Re-auth Needed';
    default: return status;
  }
}

// ─── Components ────────────────────────────────────────────────────────────

export default function ConnectionDetailPanel({
  connection,
  channel,
  color,
  onClose,
  onUpdate,
}: ConnectionDetailPanelProps) {
  const { success, error: toastError } = useToast();
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    variant: 'danger' | 'warning';
    onConfirm: () => void;
  } | null>(null);

  const loadSyncStatus = async () => {
    setLoading(true);
    try {
      const data = await api.get(`/channels/app-connections/${connection.id}/sync_status/`);
      setSyncStatus(data);
    } catch {
      toastError('Failed to load sync status');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSyncStatus();
  }, [connection.id]);

  const handleSyncNow = async () => {
    setActionLoading('sync');
    try {
      await api.post(`/channels/app-connections/${connection.id}/initial_sync/`, {
        sync_type: 'full',
      });
      success('Sync started');
      loadSyncStatus();
      onUpdate();
    } catch {
      toastError('Failed to start sync');
    } finally {
      setActionLoading(null);
    }
  };

  const handleTogglePause = async () => {
    const isPaused = connection.status === 'PAUSED';
    setActionLoading('pause');
    try {
      if (isPaused) {
        await api.post(`/channels/app-connections/${connection.id}/reconnect/`);
        success('Connection resumed');
      } else {
        await api.post(`/channels/app-connections/${connection.id}/disconnect/`);
        success('Connection paused');
      }
      onUpdate();
    } catch {
      toastError(`Failed to ${isPaused ? 'resume' : 'pause'} connection`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDisconnect = () => {
    setConfirmState({
      title: 'Disconnect Channel',
      message: `Disconnect ${channel.name}? You can reconnect later without losing data.`,
      variant: 'warning',
      onConfirm: async () => {
        setConfirmState(null);
        setActionLoading('disconnect');
        try {
          await api.post(`/channels/app-connections/${connection.id}/disconnect/`);
          success(`${channel.name} disconnected`);
          onUpdate();
          onClose();
        } catch {
          toastError('Failed to disconnect');
        } finally {
          setActionLoading(null);
        }
      },
    });
  };

  const handleDelete = () => {
    setConfirmState({
      title: 'Delete Connection',
      message: `Permanently delete the ${channel.name} connection? This cannot be undone and all sync history will be lost.`,
      variant: 'danger',
      onConfirm: async () => {
        setConfirmState(null);
        setActionLoading('delete');
        try {
          await api.del(`/channels/app-connections/${connection.id}/`);
          success(`${channel.name} connection deleted`);
          onUpdate();
          onClose();
        } catch {
          toastError('Failed to delete connection');
        } finally {
          setActionLoading(null);
        }
      },
    });
  };

  const health = syncStatus?.health_status || connection.health_status;
  const isHealthy = health?.healthy ?? true;
  const entityCounts = syncStatus?.entity_counts;

  return (
    <>
      {/* Backdrop */}
      <div
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 49 }}
        onClick={onClose}
      />

      {/* Panel */}
      <div style={{
        position: 'fixed',
        top: 0,
        right: 0,
        width: 520,
        height: '100vh',
        background: 'var(--bg)',
        borderLeft: '1px solid var(--border)',
        zIndex: 50,
        display: 'flex',
        flexDirection: 'column',
        boxShadow: 'var(--shadow-lg)',
        overflowY: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          padding: '20px 24px 16px',
          background: `linear-gradient(135deg, ${color}dd 0%, ${color} 100%)`,
          color: '#fff',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <div style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: 16,
              color: '#fff',
              flexShrink: 0,
              border: '2px solid rgba(255,255,255,0.3)',
            }}>
              {channel.name[0]}
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, fontSize: 16 }}>{channel.name}</span>
                <Badge
                  variant={statusBadgeVariant(connection.status)}
                  size="sm"
                  className=""
                >
                  {statusLabel(connection.status)}
                </Badge>
              </div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 3 }}>
                {connection.connection_name}
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
                ID: {connection.id.slice(0, 8)}…
              </div>
            </div>

            <button onClick={onClose} className="icon-btn" style={{ color: '#fff', flexShrink: 0 }}>
              <X size={18} />
            </button>
          </div>

          {/* Health pill */}
          <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ background: 'rgba(255,255,255,0.15)', borderRadius: 8, padding: '4px 12px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              {isHealthy ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
              <span style={{ opacity: 0.9 }}>Health · </span>
              <span style={{ fontWeight: 700 }}>{isHealthy ? 'Healthy' : (health?.status || 'Unhealthy')}</span>
            </div>
            {health?.latency_ms != null && (
              <div style={{ background: 'rgba(255,255,255,0.15)', borderRadius: 8, padding: '4px 12px', fontSize: 12 }}>
                <span style={{ opacity: 0.9 }}>Latency · </span>
                <span style={{ fontWeight: 700 }}>{health.latency_ms}ms</span>
              </div>
            )}
          </div>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
              <Loader2 size={20} className="animate-spin" style={{ color: 'var(--accent)' }} />
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Stats Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-dark)' }}>
                    <Clock size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Last Sync</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{formatRelativeTime(syncStatus?.last_sync_at || connection.last_sync_at)}</div>
                  </div>
                </div>
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--blue-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--blue-dark)' }}>
                    <Webhook size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Last Webhook</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{formatRelativeTime(syncStatus?.last_webhook_at || connection.last_webhook_at)}</div>
                  </div>
                </div>
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--green-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--green-dark)' }}>
                    <ShoppingCart size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Orders</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{entityCounts?.orders ?? 0}</div>
                  </div>
                </div>
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--secondary-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--secondary-dark)' }}>
                    <Package size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Products</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{entityCounts?.products ?? 0}</div>
                  </div>
                </div>
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--purple-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--purple-dark)' }}>
                    <Users size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Customers</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{entityCounts?.customers ?? 0}</div>
                  </div>
                </div>
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--lemon-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--lemon-dark)' }}>
                    <Activity size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Pending</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{entityCounts?.pending_syncs ?? 0}</div>
                  </div>
                </div>
              </div>

              {/* Webhook Health */}
              {syncStatus && (
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 10, padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <BarChart3 size={16} style={{ color: 'var(--text-muted)' }} />
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Webhook Health (24h)</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Inbound Success Rate</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: syncStatus.webhook_health.success_rate_24h >= 0.95 ? 'var(--green-dark)' : syncStatus.webhook_health.success_rate_24h >= 0.8 ? 'var(--accent-dark)' : 'var(--red-dark)' }}>
                        {Math.round(syncStatus.webhook_health.success_rate_24h * 100)}%
                      </div>
                      <div style={{ marginTop: 4, height: 4, borderRadius: 2, background: 'var(--border-light)', overflow: 'hidden' }}>
                        <div style={{
                          width: `${syncStatus.webhook_health.success_rate_24h * 100}%`,
                          height: '100%',
                          borderRadius: 2,
                          background: syncStatus.webhook_health.success_rate_24h >= 0.95 ? 'var(--green)' : syncStatus.webhook_health.success_rate_24h >= 0.8 ? 'var(--accent)' : 'var(--red)',
                          transition: 'width 0.5s ease',
                        }} />
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Push Success Rate</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: syncStatus.push_health.success_rate_24h >= 0.95 ? 'var(--green-dark)' : syncStatus.push_health.success_rate_24h >= 0.8 ? 'var(--accent-dark)' : 'var(--red-dark)' }}>
                        {Math.round(syncStatus.push_health.success_rate_24h * 100)}%
                      </div>
                      <div style={{ marginTop: 4, height: 4, borderRadius: 2, background: 'var(--border-light)', overflow: 'hidden' }}>
                        <div style={{
                          width: `${syncStatus.push_health.success_rate_24h * 100}%`,
                          height: '100%',
                          borderRadius: 2,
                          background: syncStatus.push_health.success_rate_24h >= 0.95 ? 'var(--green)' : syncStatus.push_health.success_rate_24h >= 0.8 ? 'var(--accent)' : 'var(--red)',
                          transition: 'width 0.5s ease',
                        }} />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Recent Jobs */}
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 10 }}>Recent Sync Jobs</div>
                {syncStatus?.recent_jobs && syncStatus.recent_jobs.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {syncStatus.recent_jobs.map((job) => (
                      <div key={job.id} style={{
                        background: 'var(--bg-secondary)',
                        borderRadius: 10,
                        padding: 12,
                        border: '1px solid var(--border-light)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                          <div style={{
                            width: 28,
                            height: 28,
                            borderRadius: 6,
                            background: job.status === 'completed' ? 'var(--green-soft)' : job.status === 'failed' ? 'var(--red-soft)' : 'var(--accent-soft)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: job.status === 'completed' ? 'var(--green-dark)' : job.status === 'failed' ? 'var(--red-dark)' : 'var(--accent-dark)',
                            flexShrink: 0,
                          }}>
                            {job.status === 'completed' ? <CheckCircle2 size={14} /> : job.status === 'failed' ? <AlertTriangle size={14} /> : <Loader2 size={14} className="animate-spin" />}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{job.sync_type}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatRelativeTime(job.created_at)}</div>
                          </div>
                        </div>
                        {job.progress_pct > 0 && job.status === 'running' && (
                          <div style={{ width: 60, flexShrink: 0 }}>
                            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent-dark)', textAlign: 'right' }}>{job.progress_pct}%</div>
                            <div style={{ marginTop: 2, height: 3, borderRadius: 2, background: 'var(--border-light)', overflow: 'hidden' }}>
                              <div style={{ width: `${job.progress_pct}%`, height: '100%', borderRadius: 2, background: 'var(--accent)' }} />
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="nx-table-state" style={{ padding: 20 }}>No recent sync jobs</div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div style={{
          padding: '14px 24px',
          borderTop: '1px solid var(--border-light)',
          flexShrink: 0,
          background: 'var(--bg)',
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}>
          <button
            onClick={handleSyncNow}
            disabled={actionLoading === 'sync' || connection.status === 'PAUSED'}
            className="nx-btn nx-btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            {actionLoading === 'sync' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            Sync Now
          </button>

          <button
            onClick={handleTogglePause}
            disabled={!!actionLoading}
            className="nx-btn"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              color: connection.status === 'PAUSED' ? 'var(--green)' : 'var(--text-secondary)',
              borderColor: connection.status === 'PAUSED' ? 'var(--green)' : 'var(--border)',
            }}
          >
            {actionLoading === 'pause' ? <Loader2 size={13} className="animate-spin" /> : connection.status === 'PAUSED' ? <Play size={13} /> : <Pause size={13} />}
            {connection.status === 'PAUSED' ? 'Resume' : 'Pause'}
          </button>

          <button
            onClick={handleDisconnect}
            disabled={!!actionLoading}
            className="nx-btn"
            style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)', borderColor: 'var(--border)' }}
          >
            {actionLoading === 'disconnect' ? <Loader2 size={13} className="animate-spin" /> : <Unlink size={13} />}
            Disconnect
          </button>

          <button
            onClick={handleDelete}
            disabled={!!actionLoading}
            className="nx-btn"
            style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--red)', borderColor: 'var(--red)', marginLeft: 'auto' }}
          >
            {actionLoading === 'delete' ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
            Delete
          </button>
        </div>

        {/* Confirmation Modal */}
        {confirmState && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 1000 }}>
            <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: '16px', width: '100%', maxWidth: '360px', textAlign: 'center', padding: '24px' }}>
              <div style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: confirmState.variant === 'danger' ? 'var(--red-soft)' : 'var(--accent-soft)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 12px',
                color: confirmState.variant === 'danger' ? 'var(--red)' : 'var(--accent)',
              }}>
                {confirmState.variant === 'danger' ? <Trash2 size={22} /> : <AlertTriangle size={22} />}
              </div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>{confirmState.title}</h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px' }}>{confirmState.message}</p>
              <div style={{ display: 'flex', gap: '12px' }}>
                <button onClick={() => setConfirmState(null)} style={{ flex: 1, padding: '9px 16px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>Cancel</button>
                <button onClick={confirmState.onConfirm} style={{ flex: 1, padding: '9px 16px', borderRadius: '8px', border: 'none', background: confirmState.variant === 'danger' ? 'var(--red)' : 'var(--accent)', color: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>Confirm</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
