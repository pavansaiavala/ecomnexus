import { useEffect, useState, useCallback } from 'react';
import { Cookie, Shield, X } from 'lucide-react';
import { compliance } from '../../services/api';

// ─── Constants ────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'nexus_cookie_consent';
const FINGERPRINT_KEY = 'nexus_anon_fingerprint';
const CONSENT_VERSION = '1.0';

type CookiePrefs = {
  essential: true; // always true, locked
  analytics: boolean;
  marketing: boolean;
  decidedAt: string;
  version: string;
};

// ─── Anonymous fingerprint (stable per-browser) ───────────────────────────────

function getAnonymousFingerprint(): string {
  let fp = localStorage.getItem(FINGERPRINT_KEY);
  if (fp) return fp;
  // Generate a stable random hash; browser fingerprinting proper requires more,
  // but a stable pseudonymous ID is sufficient for anonymous consent tracking.
  const seed = `${Date.now()}-${Math.random().toString(36).slice(2)}-${navigator.userAgent.length}`;
  fp = `anon_${hashString(seed)}`;
  localStorage.setItem(FINGERPRINT_KEY, fp);
  return fp;
}

function hashString(s: string): string {
  // Simple non-crypto hash — sufficient for pseudonymous identifier.
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) + s.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h).toString(36);
}

// ─── Persisted helpers ────────────────────────────────────────────────────────

function loadPrefs(): CookiePrefs | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CookiePrefs;
    if (parsed.version !== CONSENT_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

function savePrefs(prefs: CookiePrefs) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}

// ─── Styles (CSS vars, no Tailwind) ───────────────────────────────────────────

const bannerStyle: React.CSSProperties = {
  position: 'fixed',
  left: '16px',
  right: '16px',
  bottom: '16px',
  zIndex: 9998,
  background: 'var(--card-bg, #fff)',
  border: '1px solid var(--card-border, rgba(0,0,0,0.08))',
  borderRadius: 'var(--radius, 12px)',
  boxShadow: '0 10px 40px rgba(0,0,0,0.18)',
  padding: '18px 20px',
  display: 'flex',
  alignItems: 'center',
  gap: '16px',
  flexWrap: 'wrap',
};

const btnPrimary: React.CSSProperties = {
  padding: '9px 16px',
  background: 'var(--orange, #ff6b35)',
  color: '#fff',
  border: 'none',
  borderRadius: '8px',
  fontSize: '13px',
  fontWeight: 600,
  cursor: 'pointer',
};

const btnSecondary: React.CSSProperties = {
  padding: '9px 16px',
  background: 'var(--card-bg, #fff)',
  color: 'var(--text-secondary, #475569)',
  border: '1px solid var(--card-border, rgba(0,0,0,0.08))',
  borderRadius: '8px',
  fontSize: '13px',
  fontWeight: 600,
  cursor: 'pointer',
};

const backdropStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.45)',
  zIndex: 9999,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px',
};

const modalStyle: React.CSSProperties = {
  background: 'var(--card-bg, #fff)',
  borderRadius: 'var(--radius, 12px)',
  padding: '24px',
  width: '100%',
  maxWidth: '480px',
  boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function CookieBanner() {
  const [visible, setVisible] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Show banner only on first visit (no persisted prefs)
    if (!loadPrefs()) setVisible(true);
  }, []);

  const persist = useCallback(
    async (analyticsGranted: boolean, marketingGranted: boolean) => {
      setSaving(true);
      const prefs: CookiePrefs = {
        essential: true,
        analytics: analyticsGranted,
        marketing: marketingGranted,
        decidedAt: new Date().toISOString(),
        version: CONSENT_VERSION,
      };
      savePrefs(prefs);

      const subjectId = getAnonymousFingerprint();

      // Fire-and-forget both records; surface errors quietly
      const common = {
        subject_type: 'anonymous',
        subject_id: subjectId,
        version: CONSENT_VERSION,
      } as const;

      try {
        await Promise.all([
          compliance.recordConsent({
            ...common,
            purpose: 'cookies_analytics',
            action: analyticsGranted ? 'GRANTED' : 'REVOKED',
          }),
          compliance.recordConsent({
            ...common,
            purpose: 'cookies_marketing',
            action: marketingGranted ? 'GRANTED' : 'REVOKED',
          }),
        ]);
      } catch {
        // Already persisted locally; backend record can be retried later.
      } finally {
        setSaving(false);
        setCustomizeOpen(false);
        setVisible(false);
      }
    },
    []
  );

  const acceptAll = useCallback(() => persist(true, true), [persist]);
  const rejectAll = useCallback(() => persist(false, false), [persist]);
  const saveCustom = useCallback(
    () => persist(analytics, marketing),
    [persist, analytics, marketing]
  );

  const openCustomize = useCallback(() => {
    const existing = loadPrefs();
    setAnalytics(existing?.analytics ?? false);
    setMarketing(existing?.marketing ?? false);
    setCustomizeOpen(true);
  }, []);

  if (!visible && !customizeOpen) return null;

  return (
    <>
      {visible && !customizeOpen && (
        <div role="dialog" aria-label="Cookie consent" style={bannerStyle}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              flex: '1 1 320px',
              minWidth: 0,
            }}
          >
            <Cookie size={22} style={{ color: 'var(--orange, #ff6b35)', flexShrink: 0 }} />
            <div style={{ fontSize: '13px', lineHeight: 1.5, color: 'var(--text-primary, #0f172a)' }}>
              We use cookies to run this site, analyse traffic and personalise content.
              Essential cookies are always on. Choose what else you allow.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" style={btnSecondary} onClick={rejectAll} disabled={saving}>
              Reject all
            </button>
            <button type="button" style={btnSecondary} onClick={openCustomize} disabled={saving}>
              Customize
            </button>
            <button type="button" style={btnPrimary} onClick={acceptAll} disabled={saving}>
              Accept all
            </button>
          </div>
        </div>
      )}

      {customizeOpen && (
        <div
          style={backdropStyle}
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setCustomizeOpen(false);
          }}
        >
          <div style={modalStyle} role="dialog" aria-modal="true" aria-label="Cookie preferences">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '16px',
              }}
            >
              <h3 style={{ fontSize: '16px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Shield size={18} style={{ color: 'var(--orange, #ff6b35)' }} />
                Cookie preferences
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => !saving && setCustomizeOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted, #64748b)' }}
              >
                <X size={18} />
              </button>
            </div>

            <ToggleRow
              label="Essential"
              description="Required for login, security and core app functionality."
              checked={true}
              locked
            />
            <ToggleRow
              label="Analytics"
              description="Helps us understand how the product is used to improve it."
              checked={analytics}
              onChange={setAnalytics}
            />
            <ToggleRow
              label="Marketing"
              description="Allows personalised communications and campaign measurement."
              checked={marketing}
              onChange={setMarketing}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '20px' }}>
              <button type="button" style={btnSecondary} onClick={() => setCustomizeOpen(false)} disabled={saving}>
                Cancel
              </button>
              <button type="button" style={btnPrimary} onClick={saveCustom} disabled={saving}>
                {saving ? 'Saving…' : 'Save preferences'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Toggle row ───────────────────────────────────────────────────────────────

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  locked?: boolean;
  onChange?: (v: boolean) => void;
}

function ToggleRow({ label, description, checked, locked, onChange }: ToggleRowProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '12px 0',
        borderBottom: '1px solid var(--card-border, rgba(0,0,0,0.06))',
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary, #0f172a)' }}>
          {label}
          {locked && (
            <span
              style={{
                marginLeft: 8,
                fontSize: '10px',
                fontWeight: 700,
                textTransform: 'uppercase',
                padding: '2px 6px',
                borderRadius: '4px',
                background: 'var(--cream-2, #f1f5f9)',
                color: 'var(--text-muted, #64748b)',
              }}
            >
              Always on
            </span>
          )}
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-muted, #64748b)', marginTop: 2 }}>
          {description}
        </div>
      </div>
      <button
        type="button"
        aria-label={`Toggle ${label}`}
        aria-pressed={checked}
        disabled={locked}
        onClick={() => !locked && onChange?.(!checked)}
        style={{
          width: '44px',
          height: '24px',
          borderRadius: '12px',
          padding: '2px',
          background: checked ? 'var(--green, #22c55e)' : 'var(--text-muted, #94a3b8)',
          border: 'none',
          cursor: locked ? 'not-allowed' : 'pointer',
          opacity: locked ? 0.8 : 1,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: '20px',
            height: '20px',
            borderRadius: '50%',
            background: '#fff',
            transform: checked ? 'translateX(20px)' : 'translateX(0)',
            transition: 'transform 0.2s',
          }}
        />
      </button>
    </div>
  );
}
