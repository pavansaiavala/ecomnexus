import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { compliance } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';

// ─── Static document bodies (Phase 1 — will migrate to /legal/*.md later) ─────

const TOS_BODY = `## Nexus Terms of Service

Welcome to Nexus OMS. By using this platform you agree to the following terms.

1. **Use of service.** You agree to use Nexus only for lawful business purposes and in compliance with applicable laws.
2. **Accounts and security.** You are responsible for safeguarding your credentials and for all activity on your account.
3. **Data.** You retain ownership of your data. We process it to operate and improve the service subject to our Privacy Policy.
4. **Fees and billing.** Paid plans are billed per the subscription terms agreed with your account manager.
5. **Availability.** We aim for high availability but do not guarantee uninterrupted service.
6. **Termination.** You may stop using the service at any time. We may suspend access for material breach.
7. **Limitation of liability.** To the extent permitted by law, our liability is limited to fees paid in the 12 months preceding a claim.

These terms are governed by the laws of India. Disputes will be resolved in the courts of Bengaluru.`;

const PRIVACY_BODY = `## Nexus Privacy Policy

This policy explains what personal data we collect and how we use it.

1. **Data we collect.** Account information, usage telemetry, and business records you enter into Nexus.
2. **Purpose.** To operate the service, provide support, detect abuse, and comply with legal obligations.
3. **Sharing.** We do not sell personal data. We share with sub-processors (hosting, email, analytics) under strict contractual controls.
4. **Retention.** We retain data for as long as your account is active or as required by law.
5. **Your rights.** You may request export or deletion of your personal data via the Privacy Center.
6. **Security.** We use encryption in transit and at rest, role-based access controls and audit logging.
7. **Contact.** For privacy questions email privacy@nexus.example.`;

type DocumentType = 'TOS' | 'PRIVACY';

interface TosStatus {
  current_version: string;
  accepted_version: string | null;
  needs_acceptance: boolean;
}

interface PendingDoc {
  type: DocumentType;
  currentVersion: string;
  body: string;
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const backdropStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(15,23,42,0.85)',
  zIndex: 10000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px',
};

const modalStyle: React.CSSProperties = {
  background: 'var(--card-bg, #fff)',
  borderRadius: 'var(--radius, 12px)',
  padding: '28px',
  width: '100%',
  maxWidth: '680px',
  maxHeight: '90vh',
  display: 'flex',
  flexDirection: 'column',
  boxShadow: '0 30px 80px rgba(0,0,0,0.4)',
};

const btnPrimary: React.CSSProperties = {
  padding: '10px 18px',
  background: 'var(--grad-sun-veggie)',
  color: '#fff',
  border: 'none',
  borderRadius: '8px',
  fontSize: '13px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function ToSReacceptModal() {
  const { user } = useAuth();
  const [pending, setPending] = useState<PendingDoc | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Session cache of accepted types so we don't re-prompt after a successful accept
  // even if an endpoint hiccups.
  const acceptedInSessionRef = useRef<Set<DocumentType>>(new Set());

  const check = useCallback(async () => {
    if (!user) return;
    console.log('Checking ToS status...');
    for (const type of ['TOS', 'PRIVACY'] as DocumentType[]) {
      if (acceptedInSessionRef.current.has(type)) continue;
      try {
        const status = (await compliance.getTosStatus(type)) as TosStatus;
        console.log('ToS status for', type, ':', status);
        if (status?.needs_acceptance) {
          console.log('Showing', type, 'acceptance modal');
          setPending({
            type,
            currentVersion: status.current_version,
            body: type === 'TOS' ? TOS_BODY : PRIVACY_BODY,
          });
          setAgreed(false);
          return; // Only show one at a time
        } else {
          acceptedInSessionRef.current.add(type);
        }
      } catch (err) {
        console.error('ToS status check failed for', type, ':', err);
        // If the status endpoint fails, don't block the user.
      }
    }
    setPending(null);
  }, [user]);

  // Re-check on mount (new session) and on navigation events
  useEffect(() => {
    check();
  }, [check]);

  useEffect(() => {
    const handler = () => check();
    window.addEventListener('navigate', handler as EventListener);
    return () => window.removeEventListener('navigate', handler as EventListener);
  }, [check]);

  const handleAccept = useCallback(async () => {
    if (!pending) return;

    // If checkbox not checked, show error prompting user to check it
    if (!agreed) {
      setError('Please check the box above to indicate you have read and accept the terms.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await compliance.acceptTos(pending.type, pending.currentVersion);
      acceptedInSessionRef.current.add(pending.type);
      setPending(null);
      // After accepting, re-check to surface the next document
      check();
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || err?.message || 'Failed to accept. Please try again.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }, [pending, agreed, check]);

  if (!pending || !user) return null;

  const heading =
    pending.type === 'TOS' ? 'Updated Terms of Service' : 'Updated Privacy Policy';
  const subject = pending.type === 'TOS' ? 'Terms of Service' : 'Privacy Policy';

  return (
    <div
      style={backdropStyle}
      // Blocking: no click-to-dismiss
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div style={modalStyle} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
          <FileText size={20} style={{ color: 'var(--accent)' }} />
          <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary, #0f172a)' }}>
            {heading}
          </h2>
        </div>
        <p style={{ fontSize: '13px', color: 'var(--text-muted, #64748b)', marginBottom: '14px' }}>
          Please review the latest {subject} (version {pending.currentVersion}). You must accept to
          continue using Nexus.
        </p>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            border: '1px solid var(--card-border, rgba(0,0,0,0.08))',
            borderRadius: '8px',
            padding: '16px',
            background: 'var(--cream, #fafaf7)',
            fontSize: '13px',
            lineHeight: 1.55,
            color: 'var(--text-primary, #0f172a)',
            whiteSpace: 'pre-wrap',
            marginBottom: '16px',
          }}
        >
          {pending.body}
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            fontSize: '13px',
            color: 'var(--text-primary, #0f172a)',
            marginBottom: '18px',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            style={{ marginTop: 3 }}
          />
          <span>
            I have read and accept the {subject} version {pending.currentVersion}.
          </span>
        </label>

        {error && (
          <div style={{
            padding: '10px 14px',
            background: '#fee2e2',
            border: '1px solid #ef4444',
            borderRadius: '8px',
            color: '#dc2626',
            fontSize: '13px',
            marginBottom: '16px',
          }}>
            Error: {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            style={{
              ...btnPrimary,
              opacity: submitting ? 0.7 : 1,
              cursor: submitting ? 'not-allowed' : 'pointer',
            }}
            onClick={handleAccept}
            disabled={submitting}
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : null}
            Accept and continue
          </button>
        </div>
      </div>
    </div>
  );
}
