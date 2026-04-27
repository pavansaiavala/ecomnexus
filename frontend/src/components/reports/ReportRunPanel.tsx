import { useState, useEffect, useRef } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import { formatDateTime } from '../../lib/utils';

interface ReportDefinition {
  id: string;
  name: string;
  domain: string;
}

type RunStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';

interface ReportRun {
  id: string;
  status: RunStatus;
  row_count: number | null;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  columns: string[];
  preview_rows: any[];
}

export default function ReportRunPanel({
  report, onClose,
}: {
  report: ReportDefinition;
  onClose: () => void;
}) {
  const { error: showError } = useToast();
  const [run, setRun] = useState<ReportRun | null>(null);
  const [status, setStatus] = useState<RunStatus | 'IDLE'>('IDLE');
  const [progress, setProgress] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Simulate progress while running
  useEffect(() => {
    if (status === 'RUNNING') {
      const interval = setInterval(() => {
        setProgress(p => Math.min(p + Math.random() * 8, 90));
      }, 400);
      return () => clearInterval(interval);
    }
    if (status === 'COMPLETED') setProgress(100);
  }, [status]);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const startRun = async () => {
    setStatus('RUNNING');
    setProgress(5);
    setRun(null);
    stopPolling();

    let runId: string;
    try {
      const created: any = await api.reports.createRun(report.id);
      runId = created.id;
    } catch (err: any) {
      showError(err?.response?.data?.error?.message ?? 'Failed to start report');
      setStatus('IDLE');
      return;
    }

    // Poll every 2s until COMPLETED or FAILED
    pollRef.current = setInterval(async () => {
      try {
        const result: any = await api.reports.getRun(runId);
        if (result.status === 'COMPLETED' || result.status === 'FAILED') {
          stopPolling();
          setRun(result);
          setStatus(result.status);
          if (result.status === 'FAILED') {
            showError(result.error_message ?? 'Report run failed');
          }
        } else {
          setStatus(result.status as RunStatus);
        }
      } catch {
        stopPolling();
        setStatus('FAILED');
        showError('Lost connection while waiting for report');
      }
    }, 2000);
  };

  // Cleanup polling on unmount
  useEffect(() => () => stopPolling(), []);

  const downloadCsv = async () => {
    if (!run) return;
    setDownloading(true);
    try {
      const blob: any = await api.reports.downloadRun(run.id);
      const url = URL.createObjectURL(blob instanceof Blob ? blob : new Blob([blob]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${report.name.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback: build CSV from preview rows
      if (run.preview_rows?.length && run.columns?.length) {
        const headers = run.columns.join(',');
        const rows = run.preview_rows.map(row =>
          run.columns.map(col => {
            const val = row[col];
            if (val === null || val === undefined) return '';
            const str = String(val);
            return str.includes(',') || str.includes('"') || str.includes('\n')
              ? `"${str.replace(/"/g, '""')}"` : str;
          }).join(',')
        );
        const csv = [headers, ...rows].join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${report.name.replace(/\s+/g, '_')}_preview.csv`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        showError('Download failed');
      }
    } finally {
      setDownloading(false);
    }
  };

  const isRunning = status === 'RUNNING' || status === 'PENDING';
  const columns = run?.columns ?? (run?.preview_rows?.[0] ? Object.keys(run.preview_rows[0]) : []);
  const previewRows = run?.preview_rows?.slice(0, 10) ?? [];

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 59 }} onClick={onClose} />
      <div style={{
        position: 'fixed', top: '0', right: '0', bottom: '0',
        width: '680px', maxWidth: '100vw',
        background: 'var(--bg)', zIndex: 60,
        display: 'flex', flexDirection: 'column',
        boxShadow: '-8px 0 40px rgba(0,0,0,0.2)',
      }}>
        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: '17px', fontWeight: 700 }}>{report.name}</h2>
            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {run?.row_count != null
                ? `${run.row_count.toLocaleString()} rows`
                : run?.completed_at
                  ? formatDateTime(run.completed_at)
                  : 'Run to see results'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {status === 'COMPLETED' && (
              <button
                onClick={downloadCsv}
                disabled={downloading}
                style={{
                  padding: '8px 14px', background: 'var(--green)', color: '#fff',
                  border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
                  cursor: downloading ? 'not-allowed' : 'pointer', opacity: downloading ? 0.6 : 1,
                }}
              >{downloading ? 'Downloading...' : '↓ Download CSV'}</button>
            )}
            <button
              onClick={startRun}
              disabled={isRunning}
              style={{
                padding: '8px 14px',
                background: isRunning ? 'var(--cream2)' : 'var(--purple)',
                color: isRunning ? 'var(--text-muted)' : '#fff',
                border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
                cursor: isRunning ? 'not-allowed' : 'pointer',
              }}
            >{isRunning ? 'Running...' : (status === 'IDLE' ? '▶ Run Report' : '↺ Re-Run')}</button>
            <button onClick={onClose} style={{
              padding: '8px 14px', background: 'var(--bg)', border: '1px solid var(--cream3)',
              borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
            }}>Close</button>
          </div>
        </div>

        {/* Progress bar */}
        {(isRunning || status === 'COMPLETED') && (
          <div style={{ height: '4px', background: 'var(--cream2)' }}>
            <div style={{
              height: '100%', background: status === 'COMPLETED' ? 'var(--green)' : 'var(--purple)',
              width: `${progress}%`,
              transition: 'width 0.4s ease, background 0.3s ease',
            }} />
          </div>
        )}

        {/* Body */}
        <div style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
          {status === 'IDLE' && (
            <div style={{
              height: '100%', display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: '12px',
            }}>
              <div style={{ fontSize: '40px' }}>▶</div>
              <div style={{ fontSize: '16px', fontWeight: 600 }}>Ready to run</div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', maxWidth: '280px' }}>
                Click "Run Report" to execute and preview results
              </div>
              <button
                onClick={startRun}
                style={{
                  marginTop: '8px', padding: '10px 24px', background: 'var(--purple)',
                  color: '#fff', border: 'none', borderRadius: '8px',
                  fontSize: '14px', fontWeight: 600, cursor: 'pointer',
                }}
              >▶ Run Report</button>
            </div>
          )}

          {isRunning && (
            <div style={{
              height: '100%', display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center', gap: '16px',
            }}>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                Running report... {Math.round(progress)}%
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Polling for results every 2 seconds
              </div>
            </div>
          )}

          {status === 'FAILED' && (
            <div style={{
              padding: '24px', background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.2)',
              borderRadius: '8px', color: 'var(--red)', fontSize: '13px',
            }}>
              <strong>Run failed:</strong> {run?.error_message ?? 'Unknown error'}
            </div>
          )}

          {status === 'COMPLETED' && run && (
            <div>
              {/* Summary */}
              <div style={{
                display: 'flex', gap: '16px', marginBottom: '20px',
                padding: '14px', background: 'var(--cream2)', borderRadius: '8px',
              }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '22px', fontWeight: 700 }}>
                    {(run.row_count ?? previewRows.length).toLocaleString()}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Total Rows</div>
                </div>
                {run.completed_at && (
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>{formatDateTime(run.completed_at)}</div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Completed At</div>
                  </div>
                )}
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>{columns.length}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Columns</div>
                </div>
              </div>

              {/* Preview table */}
              <div style={{ marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.05em' }}>
                  Preview — first {previewRows.length} rows
                </h4>
              </div>
              {columns.length === 0 || previewRows.length === 0 ? (
                <div style={{ padding: '24px', background: 'var(--cream2)', borderRadius: '8px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                  No preview data available — download the full report to view results
                </div>
              ) : (
                <div style={{ border: '1px solid var(--cream3)', borderRadius: '8px', overflow: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
                    <thead>
                      <tr style={{ background: 'var(--cream2)', position: 'sticky', top: 0 }}>
                        {columns.map(col => (
                          <th key={col} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {col.replace(/_/g, ' ')}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid rgba(0,0,0,0.04)' }}>
                          {columns.map(col => (
                            <td key={col} style={{
                              padding: '8px 10px',
                              fontFamily: col.endsWith('_paise') || col.includes('_id') ? 'var(--mono)' : 'var(--font)',
                            }}>
                              {row[col] ?? '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
