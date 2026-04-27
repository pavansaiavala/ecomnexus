import { Handle, Position } from '@xyflow/react';
import { memo } from 'react';

interface StatusNodeData {
  label: string;
  code: string;
  status_type: 'INITIAL' | 'ACTIVE' | 'TERMINAL_SUCCESS' | 'TERMINAL_FAIL' | 'WAITING';
  color: string;
  sla_hours?: number | null;
}

const TYPE_ICONS: Record<string, string> = {
  INITIAL: '▶',
  ACTIVE: '●',
  TERMINAL_SUCCESS: '✓',
  TERMINAL_FAIL: '✕',
  WAITING: '⏸',
};

const TYPE_LABELS: Record<string, string> = {
  INITIAL: 'Start',
  ACTIVE: 'Active',
  TERMINAL_SUCCESS: 'Complete',
  TERMINAL_FAIL: 'Failed',
  WAITING: 'Waiting',
};

function StatusNode({ data, selected }: { data: StatusNodeData; selected?: boolean }) {
  const borderColor = selected ? 'var(--purple)' : data.color;
  const isTerminal = data.status_type === 'TERMINAL_SUCCESS' || data.status_type === 'TERMINAL_FAIL';

  return (
    <div
      style={{
        minWidth: '180px',
        background: 'var(--bg)',
        border: `2px solid ${borderColor}`,
        borderRadius: '12px',
        padding: '12px 14px',
        boxShadow: selected ? '0 4px 20px rgba(200,64,10,0.25)' : '0 2px 8px rgba(0,0,0,0.08)',
        fontFamily: 'var(--font)',
      }}
    >
      {/* Incoming handle (not shown on INITIAL) */}
      {data.status_type !== 'INITIAL' && (
        <Handle type="target" position={Position.Left} style={{ background: data.color, width: 10, height: 10 }} />
      )}

      {/* Type badge */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
        <span style={{
          fontSize: '10px', padding: '2px 6px', borderRadius: '4px',
          background: data.color, color: '#fff',
          fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase',
        }}>
          {TYPE_ICONS[data.status_type]} {TYPE_LABELS[data.status_type]}
        </span>
      </div>

      {/* Label */}
      <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '2px' }}>
        {data.label}
      </div>

      {/* Code (mono) */}
      <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>
        {data.code}
      </div>

      {/* SLA */}
      {data.sla_hours && (
        <div style={{ fontSize: '11px', color: 'var(--amber)', marginTop: '6px', fontWeight: 600 }}>
          ⏱ SLA: {data.sla_hours}h
        </div>
      )}

      {/* Outgoing handle (not shown on TERMINAL) */}
      {!isTerminal && (
        <Handle type="source" position={Position.Right} style={{ background: data.color, width: 10, height: 10 }} />
      )}
    </div>
  );
}

export default memo(StatusNode);
