import { useState, useRef } from 'react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface ReportDefinition {
  id: string;
  name: string;
  schedule: null | { frequency: string; time?: string; recipients?: string[]; next_run_at?: string };
}

const FREQUENCIES = [
  { value: 'DAILY',   label: 'Daily',   description: 'Runs every day at the selected time' },
  { value: 'WEEKLY',  label: 'Weekly',  description: 'Runs every Monday at the selected time' },
  { value: 'MONTHLY', label: 'Monthly', description: 'Runs on the 1st of each month' },
];

export default function ReportScheduleModal({
  report, onClose, onSaved,
}: {
  report: ReportDefinition;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { success, error: showError } = useToast();
  const [frequency, setFrequency] = useState(report.schedule?.frequency ?? 'DAILY');
  const [time, setTime] = useState(report.schedule?.time ?? '09:00');
  const [enabled, setEnabled] = useState(!!report.schedule);
  const [recipients, setRecipients] = useState<string[]>(report.schedule?.recipients ?? []);
  const [recipientInput, setRecipientInput] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addRecipient = () => {
    const email = recipientInput.trim().toLowerCase();
    if (!email) return;
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRe.test(email)) {
      showError('Enter a valid email address');
      return;
    }
    if (recipients.includes(email)) {
      setRecipientInput('');
      return;
    }
    setRecipients([...recipients, email]);
    setRecipientInput('');
    inputRef.current?.focus();
  };

  const removeRecipient = (email: string) => {
    setRecipients(recipients.filter(r => r !== email));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addRecipient();
    } else if (e.key === 'Backspace' && recipientInput === '' && recipients.length > 0) {
      setRecipients(recipients.slice(0, -1));
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const schedule = enabled
        ? { frequency, time, recipients }
        : null;
      await api.reports.updateTemplate(report.id, { schedule });
      success(enabled ? 'Schedule saved' : 'Schedule disabled');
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
        position: 'fixed', top: '80px', left: '50%', transform: 'translateX(-50%)',
        width: '500px', maxWidth: 'calc(100vw - 40px)',
        background: 'var(--bg)', borderRadius: '12px', zIndex: 60,
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: '17px', fontWeight: 700 }}>Schedule Report</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{report.name}</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>

        {/* Body */}
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>

          {/* Enable toggle */}
          <div
            onClick={() => setEnabled(!enabled)}
            style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}
          >
            <div style={{
              width: '44px', height: '24px', borderRadius: '12px', padding: '2px',
              background: enabled ? 'var(--green)' : '#d1d5db',
              transition: 'background 0.2s',
              flexShrink: 0,
            }}>
              <div style={{
                width: '20px', height: '20px', borderRadius: '50%', background: 'var(--bg)',
                transform: enabled ? 'translateX(20px)' : 'translateX(0)',
                transition: 'transform 0.2s',
                boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
              }} />
            </div>
            <span style={{ fontSize: '14px', fontWeight: 600 }}>
              {enabled ? 'Scheduled — report will run automatically' : 'Schedule disabled'}
            </span>
          </div>

          {enabled && (
            <>
              {/* Frequency */}
              <div>
                <label style={labelStyle}>Frequency</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {FREQUENCIES.map(f => (
                    <label key={f.value} style={{
                      display: 'flex', alignItems: 'flex-start', gap: '12px',
                      padding: '10px 12px', borderRadius: '8px', cursor: 'pointer',
                      border: `1.5px solid ${frequency === f.value ? 'var(--purple)' : 'var(--cream3)'}`,
                      background: frequency === f.value ? 'rgba(200,64,10,0.05)' : '#fff',
                    }}>
                      <input
                        type="radio"
                        name="frequency"
                        value={f.value}
                        checked={frequency === f.value}
                        onChange={() => setFrequency(f.value)}
                        style={{ marginTop: '2px' }}
                      />
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: frequency === f.value ? 'var(--purple)' : 'var(--text-primary)' }}>
                          {f.label}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{f.description}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Time picker */}
              <div>
                <label style={labelStyle}>Run Time</label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  style={{
                    padding: '9px 12px', border: '1px solid var(--cream3)', borderRadius: '6px',
                    fontSize: '14px', fontFamily: 'var(--font)', outline: 'none',
                    background: 'var(--bg)', cursor: 'pointer', width: '140px',
                  }}
                />
                <span style={{ marginLeft: '8px', fontSize: '11px', color: 'var(--text-muted)' }}>
                  Local time (server will normalise to UTC)
                </span>
              </div>

              {/* Recipients */}
              <div>
                <label style={labelStyle}>Email Recipients</label>
                <div style={{
                  display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center',
                  minHeight: '42px', padding: '6px 10px',
                  border: '1px solid var(--cream3)', borderRadius: '6px', background: 'var(--bg)',
                  cursor: 'text',
                }} onClick={() => inputRef.current?.focus()}>
                  {recipients.map(email => (
                    <div key={email} style={{
                      display: 'flex', alignItems: 'center', gap: '4px',
                      padding: '3px 8px', background: 'rgba(200,64,10,0.1)',
                      border: '1px solid rgba(200,64,10,0.3)', borderRadius: '20px',
                      fontSize: '12px', fontWeight: 500,
                    }}>
                      <span>{email}</span>
                      <button
                        onClick={(e) => { e.stopPropagation(); removeRecipient(email); }}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '0', fontSize: '14px', color: 'var(--text-muted)', lineHeight: 1, marginLeft: '2px' }}
                      >×</button>
                    </div>
                  ))}
                  <input
                    ref={inputRef}
                    type="email"
                    value={recipientInput}
                    onChange={(e) => setRecipientInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onBlur={addRecipient}
                    placeholder={recipients.length === 0 ? 'Add email address...' : ''}
                    style={{
                      flex: 1, minWidth: '160px', border: 'none', outline: 'none',
                      fontSize: '13px', fontFamily: 'var(--font)', background: 'transparent',
                      padding: '2px 0',
                    }}
                  />
                </div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Press Enter or comma to add. Report will be emailed as attachment.
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid var(--cream3)', display: 'flex', justifyContent: 'space-between' }}>
          <button onClick={onClose} style={{
            padding: '9px 16px', background: 'var(--bg)', border: '1px solid var(--cream3)',
            borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
          }}>Cancel</button>
          <button onClick={save} disabled={saving} style={{
            padding: '9px 20px', background: 'var(--purple)', color: '#fff',
            border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
            cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
          }}>{saving ? 'Saving...' : 'Save Schedule'}</button>
        </div>
      </div>
    </>
  );
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '11px', fontWeight: 700,
  color: 'var(--text-muted)', textTransform: 'uppercase',
  letterSpacing: '0.06em', marginBottom: '6px',
};
