import { useState } from 'react';
import { Pin, History, AlertCircle, CheckCircle2, XCircle, Clock } from 'lucide-react';

interface VersionPinIndicatorProps {
  flowId: string;
  flowName: string;
  currentVersion: string;
  pinnedVersion?: string;
  isPinned: boolean;
  onPin?: (version: string) => void;
  onUnpin?: () => void;
  versionHistory?: Array<{
    version: string;
    created_at: string;
    created_by: string;
    changes: string;
  }>;
}

export default function VersionPinIndicator({
  flowName,
  currentVersion,
  pinnedVersion,
  isPinned,
  onPin,
  onUnpin,
  versionHistory = []
}: VersionPinIndicatorProps) {
  const [showHistory, setShowHistory] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState(pinnedVersion || currentVersion);

  const isLatest = currentVersion === pinnedVersion || !isPinned;
  const displayVersion = isPinned ? pinnedVersion : currentVersion;

  return (
    <div style={{ position: 'relative' }}>
      {/* Main indicator */}
      <div 
        onClick={() => setShowHistory(!showHistory)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '4px 10px',
          background: isPinned 
            ? 'rgba(200,64,10,0.1)' 
            : 'var(--cream2)',
          border: `1px solid ${isPinned ? 'var(--purple)' : 'var(--cream3)'}`,
          borderRadius: '6px',
          cursor: 'pointer',
          fontSize: '11px',
          fontFamily: 'var(--mono)',
          color: isPinned ? 'var(--purple)' : 'var(--text-muted)'
        }}
      >
        <Pin size={12} fill={isPinned ? 'currentColor' : 'none'} />
        <span>v{displayVersion}</span>
        {isPinned && !isLatest && (
          <AlertCircle size={10} style={{ color: 'var(--amber)' }} />
        )}
      </div>

      {/* History popover */}
      {showHistory && (
        <>
          <div 
            style={{ position: 'fixed', inset: 0 }}
            onClick={() => setShowHistory(false)}
          />
          <div style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '8px',
            width: '360px',
            background: 'var(--bg)',
            borderRadius: '12px',
            boxShadow: '0 16px 48px rgba(0,0,0,0.15)',
            border: '1px solid var(--card-border)',
            zIndex: 50,
            overflow: 'hidden'
          }}>
            {/* Header */}
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--card-border)',
              background: 'var(--cream)'
            }}>
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px',
                marginBottom: '4px'
              }}>
                <History size={16} style={{ color: 'var(--purple)' }} />
                <span style={{ fontSize: '14px', fontWeight: 600 }}>{flowName}</span>
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>
                Current: v{currentVersion} • 
                {isPinned 
                  ? ` Pinned to v${pinnedVersion}` 
                  : ' Auto-updates to latest'}
              </p>
            </div>

            {/* Version list */}
            <div style={{ maxHeight: '300px', overflow: 'auto' }}>
              {versionHistory.length === 0 ? (
                <div style={{
                  padding: '24px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: '12px'
                }}>
                  No version history available
                </div>
              ) : (
                versionHistory.map((version, index) => {
                  const isCurrent = version.version === currentVersion;
                  const isPinnedTo = version.version === pinnedVersion;
                  const isSelected = version.version === selectedVersion;

                  return (
                    <div
                      key={version.version}
                      onClick={() => setSelectedVersion(version.version)}
                      style={{
                        padding: '14px 20px',
                        borderBottom: '1px solid var(--card-border)',
                        cursor: 'pointer',
                        background: isSelected ? 'rgba(200,64,10,0.05)' : 'transparent'
                      }}
                    >
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: '4px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ 
                            fontFamily: 'var(--mono)', 
                            fontSize: '13px',
                            fontWeight: 600,
                            color: isPinnedTo ? 'var(--purple)' : 'var(--text-primary)'
                          }}>
                            v{version.version}
                          </span>
                          {isCurrent && (
                            <span style={{
                              fontSize: '9px',
                              padding: '2px 6px',
                              background: 'var(--green)',
                              color: '#fff',
                              borderRadius: '4px',
                              fontWeight: 600
                            }}>
                              LATEST
                            </span>
                          )}
                          {isPinnedTo && (
                            <span style={{
                              fontSize: '9px',
                              padding: '2px 6px',
                              background: 'var(--purple)',
                              color: '#fff',
                              borderRadius: '4px',
                              fontWeight: 600
                            }}>
                              PINNED
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                          {new Date(version.created_at).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                      <p style={{ 
                        fontSize: '11px', 
                        color: 'var(--text-secondary)',
                        margin: '0 0 4px 0'
                      }}>
                        {version.changes}
                      </p>
                      <p style={{ 
                        fontSize: '10px', 
                        color: 'var(--text-muted)',
                        margin: 0
                      }}>
                        by {version.created_by}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            {/* Actions */}
            <div style={{
              padding: '16px 20px',
              borderTop: '1px solid var(--card-border)',
              background: 'var(--cream)',
              display: 'flex',
              gap: '10px'
            }}>
              {isPinned ? (
                <button
                  onClick={() => {
                    onUnpin?.();
                    setShowHistory(false);
                  }}
                  style={{
                    flex: 1,
                    padding: '10px',
                    background: 'var(--bg)',
                    border: '1px solid var(--card-border)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <XCircle size={14} />
                  Unpin Version
                </button>
              ) : (
                <button
                  onClick={() => {
                    onPin?.(selectedVersion);
                    setShowHistory(false);
                  }}
                  disabled={selectedVersion === currentVersion}
                  style={{
                    flex: 1,
                    padding: '10px',
                    background: selectedVersion === currentVersion ? 'var(--cream2)' : 'var(--purple)',
                    color: selectedVersion === currentVersion ? 'var(--text-muted)' : '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: selectedVersion === currentVersion ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <Pin size={14} />
                  Pin to v{selectedVersion}
                </button>
              )}
              <button
                onClick={() => setShowHistory(false)}
                style={{
                  padding: '10px 16px',
                  background: 'var(--bg)',
                  border: '1px solid var(--card-border)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                Close
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// Compact version for order detail panel
interface CompactVersionPinProps {
  version: string;
  isPinned: boolean;
  flowName?: string;
}

export function CompactVersionPin({ version, isPinned, flowName }: CompactVersionPinProps) {
  return (
    <div 
      title={flowName ? `${flowName} v${version}` : `Version ${version}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '2px 8px',
        background: isPinned ? 'rgba(200,64,10,0.1)' : 'var(--cream2)',
        borderRadius: '4px',
        fontSize: '10px',
        fontFamily: 'var(--mono)',
        color: isPinned ? 'var(--purple)' : 'var(--text-muted)'
      }}
    >
      {isPinned && <Pin size={10} fill="currentColor" />}
      v{version}
    </div>
  );
}
