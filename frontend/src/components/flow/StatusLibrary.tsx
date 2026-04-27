export default function StatusLibrary() {
  const onDragStart = (event: React.DragEvent, statusType: string) => {
    event.dataTransfer.setData('application/reactflow/type', statusType);
    event.dataTransfer.effectAllowed = 'move';
  };

  const templates = [
    { type: 'INITIAL',          icon: '▶', label: 'Initial',          color: '#22c55e', description: 'Start state' },
    { type: 'ACTIVE',           icon: '●', label: 'Active',           color: '#3b82f6', description: 'Processing' },
    { type: 'WAITING',          icon: '⏸', label: 'Waiting',          color: '#eab308', description: 'External input' },
    { type: 'TERMINAL_SUCCESS', icon: '✓', label: 'Completed',        color: '#15803d', description: 'Success end' },
    { type: 'TERMINAL_FAIL',    icon: '✕', label: 'Failed',           color: '#ef4444', description: 'Failure end' },
  ];

  return (
    <div style={{
      width: '220px', background: 'var(--bg)',
      borderRight: '1px solid var(--cream3)',
      padding: '20px 16px',
      overflow: 'auto',
    }}>
      <h3 style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
        letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: '12px' }}>
        Status Library
      </h3>
      <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '16px', lineHeight: 1.5 }}>
        Drag any template onto the canvas to add a new status.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {templates.map(t => (
          <div
            key={t.type}
            draggable
            onDragStart={(e) => onDragStart(e, t.type)}
            style={{
              padding: '12px',
              background: 'var(--cream2)',
              border: `1.5px dashed ${t.color}`,
              borderRadius: '8px',
              cursor: 'grab',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <span style={{
              width: '28px', height: '28px', borderRadius: '6px',
              background: t.color, color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '14px', fontWeight: 700,
            }}>{t.icon}</span>
            <div>
              <div style={{ fontSize: '12px', fontWeight: 600 }}>{t.label}</div>
              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{t.description}</div>
            </div>
          </div>
        ))}
      </div>

      <div style={{
        marginTop: '24px', padding: '12px',
        background: 'rgba(59,130,246,0.05)',
        border: '1px solid rgba(59,130,246,0.15)',
        borderRadius: '8px',
        fontSize: '11px', color: 'var(--blue)', lineHeight: 1.5,
      }}>
        💡 <strong>Tip:</strong> Click a status to edit it.
        Drag from the right handle to create a transition.
      </div>
    </div>
  );
}
