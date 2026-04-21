import { useEffect } from 'react';
import { Sparkles } from 'lucide-react';

export default function Zeron() {
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('zeron:open'));
  }, []);

  return (
    <div
      className="animate-fade-in"
      style={{
        padding: '80px 28px',
        textAlign: 'center',
        color: 'var(--text-muted)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '12px',
      }}
    >
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: 16,
          background: 'var(--grad-sun-veggie)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          marginBottom: 4,
        }}
      >
        <Sparkles size={24} />
      </div>
      <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>
        Zeron AI
      </div>
      <div style={{ fontSize: '13px', maxWidth: 320, lineHeight: 1.6 }}>
        Your AI copilot is available in the panel on the right. It has full context of the
        current module and your recent activity.
      </div>
      <div
        style={{
          marginTop: 8,
          padding: '10px 20px',
          background: 'var(--grad-sun-veggie)',
          color: '#fff',
          borderRadius: 8,
          fontSize: '13px',
          fontWeight: 600,
          cursor: 'pointer',
          border: 'none',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
        }}
        onClick={() => window.dispatchEvent(new CustomEvent('zeron:open'))}
      >
        <Sparkles size={14} /> Open Zeron Panel
      </div>
    </div>
  );
}
