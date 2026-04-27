import { useState } from 'react';
import { Check, X, Loader2, ChevronRight, SkipForward } from 'lucide-react';
import api from '../../services/api';

interface ChannelCredentialField {
  key: string;
  label: string;
  placeholder: string;
  type?: 'text' | 'password' | 'select';
  options?: string[];
}

interface PlatformConfig {
  id: string;
  name: string;
  fields: ChannelCredentialField[];
}

const PLATFORM_CONFIGS: PlatformConfig[] = [
  {
    id: 'shopify',
    name: 'Shopify',
    fields: [
      { key: 'shop_domain', label: 'Shop Domain', placeholder: 'mystore.myshopify.com' },
      { key: 'api_key', label: 'Admin API Key', placeholder: 'shppa_...', type: 'password' },
      { key: 'api_secret', label: 'Admin API Secret', placeholder: 'shpss_...', type: 'password' },
    ],
  },
  {
    id: 'amazon',
    name: 'Amazon',
    fields: [
      { key: 'seller_id', label: 'Seller ID', placeholder: 'AXXXXXXXXXX' },
      { key: 'mws_auth_token', label: 'MWS Auth Token', placeholder: 'amzn.mws.xxx', type: 'password' },
      { key: 'region', label: 'Region', placeholder: 'Select region', type: 'select', options: ['India', 'US', 'EU'] },
      { key: 'sp_api_client_id', label: 'SP-API Client ID', placeholder: 'amzn1.application-oa2-client.xxx', type: 'password' },
      { key: 'sp_api_client_secret', label: 'SP-API Client Secret', placeholder: 'xxx', type: 'password' },
    ],
  },
  {
    id: 'flipkart',
    name: 'Flipkart',
    fields: [
      { key: 'client_id', label: 'Client ID', placeholder: 'fk-client-id', type: 'password' },
      { key: 'client_secret', label: 'Client Secret', placeholder: 'fk-client-secret', type: 'password' },
    ],
  },
  {
    id: 'woocommerce',
    name: 'WooCommerce',
    fields: [
      { key: 'store_url', label: 'Store URL', placeholder: 'https://mystore.com' },
      { key: 'consumer_key', label: 'Consumer Key', placeholder: 'ck_xxx', type: 'password' },
      { key: 'consumer_secret', label: 'Consumer Secret', placeholder: 'cs_xxx', type: 'password' },
    ],
  },
];

interface OnboardingChannelSetupProps {
  businessProfile: { channelsDetected: Array<{ id: string; name: string }> };
  answers: Record<string, unknown>;
  onComplete: () => void;
  onSkip: () => void;
}

type VerifyStatus = 'idle' | 'verifying' | 'success' | 'error';

export default function OnboardingChannelSetup({
  businessProfile,
  answers,
  onComplete,
  onSkip,
}: OnboardingChannelSetupProps) {
  const detectedIds = new Set([
    ...businessProfile.channelsDetected.map(c => c.id.toLowerCase()),
  ]);

  const marketplaces = answers['q_marketplaces'];
  if (Array.isArray(marketplaces)) {
    marketplaces.forEach((m: string) => detectedIds.add(m.toLowerCase()));
  }
  const platform = answers['q_platform'];
  if (typeof platform === 'string') detectedIds.add(platform.toLowerCase());

  detectedIds.add('shopify');

  const activePlatforms = PLATFORM_CONFIGS.filter(p => detectedIds.has(p.id));
  const platforms = activePlatforms.length > 0 ? activePlatforms : PLATFORM_CONFIGS.slice(0, 2);

  const [selectedId, setSelectedId] = useState<string>(platforms[0]?.id ?? '');
  const [credentials, setCredentials] = useState<Record<string, Record<string, string>>>({});
  const [verifyStatus, setVerifyStatus] = useState<Record<string, VerifyStatus>>({});
  const [verifyError, setVerifyError] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});

  const selectedPlatform = platforms.find(p => p.id === selectedId);
  const currentCreds = credentials[selectedId] ?? {};

  const updateField = (key: string, value: string) => {
    setCredentials(prev => ({
      ...prev,
      [selectedId]: { ...(prev[selectedId] ?? {}), [key]: value },
    }));
  };

  const handleVerify = async () => {
    if (!selectedPlatform) return;
    setVerifyStatus(prev => ({ ...prev, [selectedId]: 'verifying' }));
    setVerifyError(prev => ({ ...prev, [selectedId]: '' }));
    try {
      await api.onboarding.verifyChannel({ platform: selectedId, credentials: currentCreds });
      setVerifyStatus(prev => ({ ...prev, [selectedId]: 'success' }));
    } catch {
      setVerifyStatus(prev => ({ ...prev, [selectedId]: 'error' }));
      setVerifyError(prev => ({ ...prev, [selectedId]: 'Connection failed. Check credentials and try again.' }));
    }
  };

  const handleSavePlatform = () => {
    setSaved(prev => ({ ...prev, [selectedId]: true }));
    const nextUnsaved = platforms.find(p => p.id !== selectedId && !saved[p.id]);
    if (nextUnsaved) setSelectedId(nextUnsaved.id);
  };

  const completedCount = Object.keys(saved).length;
  const totalCount = platforms.length;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 10000,
      background: 'var(--bg)',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
    }}>
      <div style={{
        padding: '0 32px',
        borderBottom: '1px solid var(--border)',
        background: 'var(--bg)',
        flexShrink: 0,
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 0 12px',
        }}>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--purple)', marginBottom: '2px' }}>
              Channel Setup
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              {completedCount} of {totalCount} channels configured
            </div>
          </div>
          <button
            onClick={onSkip}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              fontSize: '13px',
              fontWeight: 500,
            }}
          >
            <SkipForward size={14} /> Skip for now
          </button>
        </div>
        <div style={{ height: '4px', background: 'var(--border)', borderRadius: '4px', marginBottom: '0', overflow: 'hidden' }}>
          <div style={{
            height: '100%',
            background: 'var(--grad-sun-veggie)',
            borderRadius: '4px',
            width: `${totalCount > 0 ? (completedCount / totalCount) * 100 : 0}%`,
            transition: 'width 0.4s ease',
          }} />
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <div style={{
          width: '260px',
          flexShrink: 0,
          borderRight: '1px solid var(--border)',
          overflowY: 'auto',
          padding: '16px 0',
        }}>
          {platforms.map(platform => {
            const isSelected = platform.id === selectedId;
            const isSaved = saved[platform.id];
            const status = verifyStatus[platform.id];
            return (
              <button
                key={platform.id}
                onClick={() => setSelectedId(platform.id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 20px',
                  background: isSelected ? 'var(--purple-soft)' : 'none',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  borderLeft: isSelected ? '3px solid var(--purple)' : '3px solid transparent',
                  transition: 'all 0.12s',
                }}
              >
                <span style={{
                  fontSize: '14px',
                  fontWeight: isSelected ? 600 : 500,
                  color: isSelected ? 'var(--purple-dark)' : 'var(--text-primary)',
                }}>
                  {platform.name}
                </span>
                {isSaved || status === 'success' ? (
                  <div style={{
                    width: '18px',
                    height: '18px',
                    borderRadius: '50%',
                    background: 'var(--green)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <Check size={10} color="#fff" />
                  </div>
                ) : (
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--border)' }} />
                )}
              </button>
            );
          })}
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '28px 40px' }}>
          {selectedPlatform && (
            <>
              <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Connect {selectedPlatform.name}
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px' }}>
                You can update these credentials anytime in Settings → Marketplace.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '480px' }}>
                {selectedPlatform.fields.map(field => (
                  <div key={field.key}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                      {field.label}
                    </label>
                    {field.type === 'select' ? (
                      <select
                        className="nx-input"
                        value={currentCreds[field.key] ?? ''}
                        onChange={e => updateField(field.key, e.target.value)}
                        style={{ padding: '10px 12px', fontSize: '14px', borderRadius: '8px', width: '100%' }}
                      >
                        <option value="">Select {field.label}</option>
                        {field.options?.map(opt => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="nx-input"
                        type={field.type === 'password' ? 'password' : 'text'}
                        value={currentCreds[field.key] ?? ''}
                        onChange={e => updateField(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        style={{ padding: '10px 12px', fontSize: '14px', borderRadius: '8px', width: '100%' }}
                      />
                    )}
                  </div>
                ))}

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginTop: '8px' }}>
                  <button
                    onClick={handleVerify}
                    disabled={verifyStatus[selectedId] === 'verifying'}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '10px 18px',
                      borderRadius: '8px',
                      border: '1.5px solid var(--border)',
                      background: 'var(--bg)',
                      color: 'var(--text-secondary)',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: verifyStatus[selectedId] === 'verifying' ? 'not-allowed' : 'pointer',
                      transition: 'all 0.12s',
                    }}
                  >
                    {verifyStatus[selectedId] === 'verifying' ? (
                      <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                    ) : verifyStatus[selectedId] === 'success' ? (
                      <Check size={14} color="var(--green)" />
                    ) : verifyStatus[selectedId] === 'error' ? (
                      <X size={14} color="var(--red)" />
                    ) : null}
                    Test Connection
                  </button>

                  <button
                    className="nx-btn nx-btn-primary"
                    onClick={handleSavePlatform}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '10px 20px',
                      borderRadius: '8px',
                      fontSize: '13px',
                    }}
                  >
                    Save & Continue <ChevronRight size={14} />
                  </button>
                </div>

                {verifyStatus[selectedId] === 'success' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--green-dark)', fontSize: '13px' }}>
                    <Check size={14} /> Connected successfully
                  </div>
                )}
                {verifyStatus[selectedId] === 'error' && verifyError[selectedId] && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--red)', fontSize: '13px' }}>
                    <X size={14} /> {verifyError[selectedId]}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div style={{
        padding: '16px 32px',
        borderTop: '1px solid var(--border)',
        display: 'flex',
        justifyContent: 'flex-end',
        gap: '12px',
        flexShrink: 0,
        background: 'var(--bg)',
      }}>
        <button
          onClick={onSkip}
          style={{
            padding: '10px 20px',
            borderRadius: '8px',
            border: 'none',
            background: 'none',
            color: 'var(--text-muted)',
            fontSize: '13px',
            cursor: 'pointer',
          }}
        >
          Skip for now
        </button>
        <button
          className="nx-btn nx-btn-primary"
          onClick={onComplete}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '10px 24px',
            borderRadius: '8px',
            fontSize: '14px',
            fontWeight: 600,
          }}
        >
          Save & Continue <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
