import { useState } from 'react';
import { X, Plus, Send, SkipForward } from 'lucide-react';
import api from '../../services/api';

interface OnboardingTeamSetupProps {
  onComplete: () => void;
  onSkip: () => void;
}

const ROLES = ['Operations', 'Warehouse', 'Finance', 'Customer Support', 'Admin'];

interface TeamMember {
  id: string;
  email: string;
  role: string;
}

function makeId() {
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function OnboardingTeamSetup({ onComplete, onSkip }: OnboardingTeamSetupProps) {
  const [members, setMembers] = useState<TeamMember[]>([
    { id: makeId(), email: '', role: 'Operations' },
  ]);
  const [sending, setSending] = useState(false);

  const updateMember = (id: string, field: keyof TeamMember, value: string) => {
    setMembers(prev => prev.map(m => m.id === id ? { ...m, [field]: value } : m));
  };

  const addMember = () => {
    setMembers(prev => [...prev, { id: makeId(), email: '', role: 'Operations' }]);
  };

  const removeMember = (id: string) => {
    setMembers(prev => prev.filter(m => m.id !== id));
  };

  const validMembers = members.filter(m => m.email.trim() && m.email.includes('@'));

  const handleSendInvites = async () => {
    if (validMembers.length === 0) { onComplete(); return; }
    setSending(true);
    try {
      // Add 5s timeout wrapper to ensure we don't hang indefinitely
      await Promise.race([
        api.post('/users/invite/', { invites: validMembers.map(m => ({ email: m.email, role: m.role })) }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000))
      ]);
    } catch {
      // Proceed regardless of API availability or timeout
    }
    setSending(false);
    onComplete();
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 10000,
      background: 'var(--bg)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      overflowY: 'auto',
    }}>
      <div style={{
        width: '100%',
        maxWidth: '560px',
        display: 'flex',
        flexDirection: 'column',
        gap: '24px',
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '50%',
            background: 'var(--purple-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px',
          }}>
            <Send size={20} color="var(--purple)" />
          </div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '8px', letterSpacing: '-0.4px' }}>
            Invite Your Team
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Add colleagues who will use EcomNexus. You can always invite more from Settings.
          </p>
        </div>

        <div style={{
          background: 'var(--bg)',
          border: '1px solid var(--border)',
          borderRadius: '12px',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}>
          {members.map((member, idx) => (
            <div key={member.id} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
              <input
                className="nx-input"
                type="email"
                value={member.email}
                onChange={e => updateMember(member.id, 'email', e.target.value)}
                placeholder={`colleague@company.com`}
                style={{ flex: 1, padding: '10px 12px', fontSize: '14px', borderRadius: '8px' }}
              />
              <select
                className="nx-input"
                value={member.role}
                onChange={e => updateMember(member.id, 'role', e.target.value)}
                style={{ padding: '10px 12px', fontSize: '13px', borderRadius: '8px', minWidth: '150px' }}
              >
                {ROLES.map(role => (
                  <option key={role} value={role}>{role}</option>
                ))}
              </select>
              {idx > 0 && (
                <button
                  onClick={() => removeMember(member.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'none',
                    cursor: 'pointer',
                    color: 'var(--text-muted)',
                    flexShrink: 0,
                  }}
                >
                  <X size={14} />
                </button>
              )}
              {idx === 0 && <div style={{ width: '32px', flexShrink: 0 }} />}
            </div>
          ))}

          <button
            onClick={addMember}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 12px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--purple)',
              fontSize: '13px',
              fontWeight: 600,
              alignSelf: 'flex-start',
            }}
          >
            <Plus size={14} /> Add another
          </button>
        </div>

        {validMembers.length > 0 && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {validMembers.map(m => (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px 4px 8px',
                  background: 'var(--purple-soft)',
                  border: '1px solid var(--purple-light)',
                  borderRadius: '20px',
                  fontSize: '12px',
                  color: 'var(--purple-dark)',
                  fontWeight: 500,
                }}
              >
                <div style={{
                  width: '18px',
                  height: '18px',
                  borderRadius: '50%',
                  background: 'var(--grad-sun-veggie)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '9px',
                  color: '#fff',
                  fontWeight: 700,
                }}>
                  {m.email[0]?.toUpperCase()}
                </div>
                {m.email}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button
            className="nx-btn nx-btn-primary nx-btn-block"
            onClick={handleSendInvites}
            disabled={sending}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '13px 24px',
              fontSize: '15px',
              fontWeight: 700,
              borderRadius: '10px',
            }}
          >
            <Send size={15} />
            {validMembers.length > 0 ? `Send ${validMembers.length} Invite${validMembers.length > 1 ? 's' : ''} & Continue` : 'Continue'}
          </button>
          <button
            onClick={onSkip}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 24px',
              borderRadius: '10px',
              border: 'none',
              background: 'none',
              color: 'var(--text-muted)',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            <SkipForward size={14} /> Skip for now
          </button>
        </div>
      </div>
    </div>
  );
}
