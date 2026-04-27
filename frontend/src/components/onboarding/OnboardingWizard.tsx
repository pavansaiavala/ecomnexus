import { useState, useEffect } from 'react';
import {
  CheckCircle, Store, Zap, Package, ArrowRight,
  Building2, Globe, ShoppingBag, X, Loader2,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Types ───────────────────────────────────────────────────────

interface Props {
  onComplete: () => void;
}

interface StoreForm {
  store_name: string;
  timezone: string;
  logo_url: string;
}

interface FinanceForm {
  gstin: string;
  company_name: string;
  fiscal_year_start: 'April' | 'January';
  invoice_prefix: string;
}

interface ProductForm {
  name: string;
  sku: string;
  price: string;
  stock_quantity: string;
}

type Channel = 'Shopify' | 'WooCommerce' | 'Amazon' | 'Flipkart' | 'Manual';

interface ChannelCred {
  shop_url?: string;
  api_key?: string;
  api_secret?: string;
  site_url?: string;
  consumer_key?: string;
  consumer_secret?: string;
}

// ─── Completed state tracking ─────────────────────────────────────

interface Completed {
  storeName: string;
  financeConfig: boolean;
  channel: Channel | null;
}

// ─── Shared field styles ──────────────────────────────────────────

const INPUT: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  border: '1px solid var(--border-light)',
  borderRadius: '8px',
  fontSize: '14px',
  background: 'var(--bg)',
  color: 'var(--text-primary)',
  boxSizing: 'border-box',
};

const LABEL: React.CSSProperties = {
  display: 'block',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--text-secondary)',
  marginBottom: '6px',
};

const FIELD: React.CSSProperties = { marginBottom: '16px' };

// ─── Step 1: Store Setup ──────────────────────────────────────────

function StoreStep({
  onNext,
}: {
  onNext: (storeName: string) => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<StoreForm>({
    store_name: '',
    timezone: 'Asia/Kolkata',
    logo_url: '',
  });
  const [saving, setSaving] = useState(false);

  const set = (k: keyof StoreForm, v: string) =>
    setForm(f => ({ ...f, [k]: v }));

  const handleNext = async () => {
    if (!form.store_name.trim()) {
      toast.error('Store name is required');
      return;
    }
    setSaving(true);
    try {
      await api.settings.saveSettings({
        namespace: 'store',
        value: {
          store_name: form.store_name,
          timezone: form.timezone,
          currency: 'INR',
          logo_url: form.logo_url,
        },
      });
      onNext(form.store_name);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save store settings');
    } finally {
      setSaving(false);
    }
  };

  const TIMEZONES = [
    'Asia/Kolkata',
    'UTC',
    'US/Eastern',
    'Europe/London',
    'Asia/Dubai',
  ];

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
        <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'var(--accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Store size={22} color="var(--accent-dark)" />
        </div>
        <div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>Set up your store</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>Basic information about your business</div>
        </div>
      </div>

      <div style={FIELD}>
        <label style={LABEL}>Store Name *</label>
        <input
          style={INPUT}
          value={form.store_name}
          onChange={e => set('store_name', e.target.value)}
          placeholder="e.g. My Awesome Store"
          autoFocus
        />
      </div>

      <div style={FIELD}>
        <label style={LABEL}>Timezone</label>
        <select
          style={INPUT}
          value={form.timezone}
          onChange={e => set('timezone', e.target.value)}
        >
          {TIMEZONES.map(tz => (
            <option key={tz} value={tz}>{tz}</option>
          ))}
        </select>
      </div>

      <div style={FIELD}>
        <label style={LABEL}>Default Currency</label>
        <input style={{ ...INPUT, background: 'var(--bg-secondary)', color: 'var(--text-muted)', cursor: 'not-allowed' }} value="INR — Indian Rupee (₹)" readOnly />
      </div>

      <div style={FIELD}>
        <label style={LABEL}>Logo URL (optional)</label>
        <input
          style={INPUT}
          value={form.logo_url}
          onChange={e => set('logo_url', e.target.value)}
          placeholder="https://example.com/logo.png"
          type="url"
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
        <button
          className="nx-btn primary"
          onClick={handleNext}
          disabled={saving}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 24px' }}
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : null}
          Next <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Step 2: Finance Config ───────────────────────────────────────

function FinanceStep({
  onNext,
  onBack,
}: {
  onNext: () => void;
  onBack: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<FinanceForm>({
    gstin: '',
    company_name: '',
    fiscal_year_start: 'April',
    invoice_prefix: 'INV-',
  });
  const [saving, setSaving] = useState(false);

  const set = (k: keyof FinanceForm, v: string) =>
    setForm(f => ({ ...f, [k]: v }));

  const handleNext = async () => {
    setSaving(true);
    try {
      await api.settings.saveSettings({
        namespace: 'finance',
        value: {
          gstin: form.gstin,
          company_name: form.company_name,
          fiscal_year_start: form.fiscal_year_start,
          invoice_prefix: form.invoice_prefix,
        },
      });
      onNext();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save finance settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
        <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'var(--green-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Building2 size={22} color="var(--green-dark)" />
        </div>
        <div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>Finance & Tax</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>GST, invoicing and fiscal year settings</div>
        </div>
      </div>

      <div style={FIELD}>
        <label style={LABEL}>GSTIN</label>
        <input
          style={INPUT}
          value={form.gstin}
          onChange={e => set('gstin', e.target.value.toUpperCase().slice(0, 15))}
          placeholder="15-character GST number"
          maxLength={15}
        />
      </div>

      <div style={FIELD}>
        <label style={LABEL}>Company Name</label>
        <input
          style={INPUT}
          value={form.company_name}
          onChange={e => set('company_name', e.target.value)}
          placeholder="Legal entity name"
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
        <div>
          <label style={LABEL}>Fiscal Year Start</label>
          <select
            style={INPUT}
            value={form.fiscal_year_start}
            onChange={e => set('fiscal_year_start', e.target.value as 'April' | 'January')}
          >
            <option value="April">April</option>
            <option value="January">January</option>
          </select>
        </div>
        <div>
          <label style={LABEL}>Invoice Prefix</label>
          <input
            style={INPUT}
            value={form.invoice_prefix}
            onChange={e => set('invoice_prefix', e.target.value)}
            placeholder="INV-"
          />
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px' }}>
        <button className="nx-btn" onClick={onBack}>Back</button>
        <button
          className="nx-btn primary"
          onClick={handleNext}
          disabled={saving}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 24px' }}
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : null}
          Next <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}

// ─── Step 3: Connect Channel ──────────────────────────────────────

const CHANNEL_TILES: { id: Channel; icon: React.ReactNode; label: string }[] = [
  { id: 'Shopify', icon: <ShoppingBag size={22} />, label: 'Shopify' },
  { id: 'WooCommerce', icon: <Globe size={22} />, label: 'WooCommerce' },
  { id: 'Amazon', icon: <Zap size={22} />, label: 'Amazon' },
  { id: 'Flipkart', icon: <Package size={22} />, label: 'Flipkart' },
  { id: 'Manual', icon: <Store size={22} />, label: 'Manual' },
];

function ChannelStep({
  onNext,
  onBack,
  onSelectedChannel,
}: {
  onNext: (channel: Channel | null) => void;
  onBack: () => void;
  onSelectedChannel: (ch: Channel | null) => void;
}) {
  const toast = useToast();
  const [selected, setSelected] = useState<Channel | null>(null);
  const [cred, setCred] = useState<ChannelCred>({});
  const [saving, setSaving] = useState(false);

  const handleSelect = (ch: Channel) => {
    setSelected(prev => (prev === ch ? null : ch));
    onSelectedChannel(ch);
    setCred({});
  };

  const handleConnect = async () => {
    if (!selected || selected === 'Manual' || selected === 'Amazon' || selected === 'Flipkart') {
      onNext(selected);
      return;
    }
    setSaving(true);
    try {
      if (selected === 'Shopify') {
        await api.post('/marketplace/channels/shopify/connect/', cred);
      } else if (selected === 'WooCommerce') {
        await api.bridges.connectWooCommerce(cred);
      }
      toast.success(`${selected} connected`);
      onNext(selected);
    } catch (err: any) {
      toast.error(err?.message || `Failed to connect ${selected}`);
    } finally {
      setSaving(false);
    }
  };

  const showCredForm = selected === 'Shopify' || selected === 'WooCommerce';

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
        <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'var(--blue-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Globe size={22} color="var(--blue-dark)" />
        </div>
        <div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>Connect a Channel</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>Sync orders from your sales channels</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '10px', marginBottom: '20px' }}>
        {CHANNEL_TILES.map(({ id, icon, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => handleSelect(id)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '8px',
              padding: '16px 8px',
              borderRadius: '12px',
              border: `2px solid ${selected === id ? 'var(--accent)' : 'var(--border-light)'}`,
              background: selected === id ? 'var(--accent-light, #f0f4ff)' : 'var(--bg-secondary)',
              cursor: 'pointer',
              color: selected === id ? 'var(--accent)' : 'var(--text-secondary)',
              fontWeight: 600,
              fontSize: '12px',
              transition: 'all 0.15s',
            }}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      {showCredForm && (
        <div style={{ background: 'var(--bg-secondary)', borderRadius: '10px', padding: '16px', marginBottom: '16px' }}>
          {selected === 'Shopify' && (
            <>
              <div style={FIELD}>
                <label style={LABEL}>Shopify Store URL</label>
                <input style={INPUT} value={cred.shop_url || ''} onChange={e => setCred(c => ({ ...c, shop_url: e.target.value }))} placeholder="mystore.myshopify.com" />
              </div>
              <div style={FIELD}>
                <label style={LABEL}>API Key</label>
                <input style={INPUT} value={cred.api_key || ''} onChange={e => setCred(c => ({ ...c, api_key: e.target.value }))} placeholder="API Key" />
              </div>
              <div>
                <label style={LABEL}>API Secret</label>
                <input style={INPUT} type="password" value={cred.api_secret || ''} onChange={e => setCred(c => ({ ...c, api_secret: e.target.value }))} placeholder="API Secret" />
              </div>
            </>
          )}
          {selected === 'WooCommerce' && (
            <>
              <div style={FIELD}>
                <label style={LABEL}>Site URL</label>
                <input style={INPUT} value={cred.site_url || ''} onChange={e => setCred(c => ({ ...c, site_url: e.target.value }))} placeholder="https://mystore.com" />
              </div>
              <div style={FIELD}>
                <label style={LABEL}>Consumer Key</label>
                <input style={INPUT} value={cred.consumer_key || ''} onChange={e => setCred(c => ({ ...c, consumer_key: e.target.value }))} placeholder="ck_…" />
              </div>
              <div>
                <label style={LABEL}>Consumer Secret</label>
                <input style={INPUT} type="password" value={cred.consumer_secret || ''} onChange={e => setCred(c => ({ ...c, consumer_secret: e.target.value }))} placeholder="cs_…" />
              </div>
            </>
          )}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
        <button className="nx-btn" onClick={onBack}>Back</button>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={() => onNext(null)}
            style={{ background: 'none', border: 'none', fontSize: '13px', color: 'var(--text-muted)', cursor: 'pointer', textDecoration: 'underline' }}
          >
            Skip for now
          </button>
          {selected && (
            <button
              className="nx-btn primary"
              onClick={handleConnect}
              disabled={saving}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 24px' }}
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : null}
              Connect <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Step 4: Add First Product ────────────────────────────────────

function ProductStep({
  onNext,
  onBack,
}: {
  onNext: () => void;
  onBack: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<ProductForm>({ name: '', sku: '', price: '', stock_quantity: '' });
  const [saving, setSaving] = useState(false);

  const set = (k: keyof ProductForm, v: string) =>
    setForm(f => ({ ...f, [k]: v }));

  const handleCreate = async () => {
    if (!form.name.trim()) {
      toast.error('Product name is required');
      return;
    }
    setSaving(true);
    try {
      await api.products.create({
        name: form.name,
        sku: form.sku,
        price_paise: Math.round(parseFloat(form.price || '0') * 100),
        stock_quantity: parseInt(form.stock_quantity || '0', 10),
      });
      toast.success('Product created');
      onNext();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create product');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
        <div style={{ width: '44px', height: '44px', borderRadius: '12px', background: 'var(--lemon-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Package size={22} color="var(--lemon-dark)" />
        </div>
        <div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>Add Your First Product</div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>Add a product to your catalog to get started</div>
        </div>
      </div>

      <div style={FIELD}>
        <label style={LABEL}>Product Name *</label>
        <input
          style={INPUT}
          value={form.name}
          onChange={e => set('name', e.target.value)}
          placeholder="e.g. Blue T-Shirt"
          autoFocus
        />
      </div>

      <div style={FIELD}>
        <label style={LABEL}>SKU</label>
        <input
          style={INPUT}
          value={form.sku}
          onChange={e => set('sku', e.target.value)}
          placeholder="e.g. TSHIRT-BLUE-L"
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
        <div>
          <label style={LABEL}>Price (₹) *</label>
          <input
            style={INPUT}
            type="number"
            min="0"
            step="0.01"
            value={form.price}
            onChange={e => set('price', e.target.value)}
            placeholder="0.00"
          />
        </div>
        <div>
          <label style={LABEL}>Stock Quantity</label>
          <input
            style={INPUT}
            type="number"
            min="0"
            value={form.stock_quantity}
            onChange={e => set('stock_quantity', e.target.value)}
            placeholder="0"
          />
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
        <button className="nx-btn" onClick={onBack}>Back</button>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={onNext}
            style={{ background: 'none', border: 'none', fontSize: '13px', color: 'var(--text-muted)', cursor: 'pointer', textDecoration: 'underline' }}
          >
            Skip for now
          </button>
          <button
            className="nx-btn primary"
            onClick={handleCreate}
            disabled={saving}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 24px' }}
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : null}
            Create Product <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Step 5: Done ─────────────────────────────────────────────────

function DoneStep({
  completed,
  onComplete,
  onBack,
}: {
  completed: Completed;
  onComplete: () => void;
  onBack: () => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const handleGoToDashboard = async () => {
    setSaving(true);
    try {
      await api.settings.saveSettings({
        namespace: 'core',
        value: { onboarding_complete: true },
      });
      localStorage.setItem('nx_onboarding_complete', '1');
      localStorage.removeItem('nx_onboarding_step');
      onComplete();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to complete onboarding');
    } finally {
      setSaving(false);
    }
  };

  const completedItems = [
    completed.storeName
      ? { label: `Store name set: "${completed.storeName}"`, done: true }
      : { label: 'Store name — skipped', done: false },
    { label: 'Finance config saved', done: completed.financeConfig },
    completed.channel
      ? { label: `Channel connected: ${completed.channel}`, done: true }
      : { label: 'Channel connection — skipped', done: false },
  ];

  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ marginBottom: '24px' }}>
        <div style={{ width: '72px', height: '72px', borderRadius: '50%', background: 'var(--green-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
          <CheckCircle size={38} color="var(--green-dark)" />
        </div>
        <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '6px' }}>You're all set!</div>
        <div style={{ fontSize: '14px', color: 'var(--text-muted)' }}>Nexus is ready to use. Here's a summary of what you configured:</div>
      </div>

      <div style={{ textAlign: 'left', background: 'var(--bg-secondary)', borderRadius: '12px', padding: '16px 20px', marginBottom: '28px' }}>
        {completedItems.map((item, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 0', borderBottom: i < completedItems.length - 1 ? '1px solid var(--border-light)' : 'none' }}>
            <div style={{ flexShrink: 0 }}>
              {item.done
                ? <CheckCircle size={16} color="var(--green-dark)" />
                : <div style={{ width: '16px', height: '16px', borderRadius: '50%', border: '2px solid var(--border-light)', background: 'var(--bg-tertiary)' }} />
              }
            </div>
            <span style={{ fontSize: '13px', color: item.done ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: item.done ? 500 : 400 }}>
              {item.label}
            </span>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="nx-btn" onClick={onBack}>Back</button>
        <button
          className="nx-btn primary"
          onClick={handleGoToDashboard}
          disabled={saving}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 28px', fontSize: '14px' }}
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
          Go to Dashboard
        </button>
      </div>
    </div>
  );
}

// ─── OnboardingWizard ─────────────────────────────────────────────

const STEPS = [
  'Store Setup',
  'Finance Config',
  'Connect Channel',
  'First Product',
  'Done',
];

export default function OnboardingWizard({ onComplete }: Props) {
  const [step, setStep] = useState<number>(() => {
    const saved = localStorage.getItem('nx_onboarding_step');
    if (saved !== null) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 4) return parsed;
    }
    return 0;
  });
  const [completed, setCompleted] = useState<Completed>({
    storeName: '',
    financeConfig: false,
    channel: null,
  });

  // On mount: check if onboarding is already complete via localStorage or API
  useEffect(() => {
    if (localStorage.getItem('nx_onboarding_complete') === '1') {
      onComplete();
      return;
    }
    api.settings.getSettings('core')
      .then((res: any) => {
        const value = res?.value ?? res?.results?.[0]?.value ?? null;
        if (value?.onboarding_complete === true) {
          localStorage.setItem('nx_onboarding_complete', '1');
          onComplete();
        }
      })
      .catch(() => { /* ignore — show wizard if settings call fails */ });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist current step whenever it changes
  useEffect(() => {
    localStorage.setItem('nx_onboarding_step', String(step));
  }, [step]);

  const progress = ((step + 1) / STEPS.length) * 100;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 2000,
      background: 'var(--bg)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      overflowY: 'auto',
    }}>
      {/* Top bar */}
      <div style={{
        width: '100%',
        borderBottom: '1px solid var(--border-light)',
        padding: '0 28px',
        background: 'var(--bg)',
        position: 'sticky',
        top: 0,
        zIndex: 10,
      }}>
        {/* Logo / brand row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 0 10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Zap size={16} color="#fff" />
            </div>
            <span style={{ fontWeight: 700, fontSize: '16px', color: 'var(--text-primary)' }}>Nexus Setup</span>
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 500 }}>
            Step {step + 1} of {STEPS.length}
          </div>
        </div>

        {/* Progress bar */}
        <div style={{ height: '4px', background: 'var(--bg-secondary)', borderRadius: '4px', marginBottom: '10px' }}>
          <div style={{
            height: '4px',
            width: `${progress}%`,
            background: 'var(--accent)',
            borderRadius: '4px',
            transition: 'width 0.35s ease',
          }} />
        </div>

        {/* Step pills */}
        <div style={{ display: 'flex', gap: '6px', paddingBottom: '12px', overflowX: 'auto' }}>
          {STEPS.map((s, i) => (
            <div key={i} style={{
              padding: '3px 12px',
              borderRadius: '20px',
              fontSize: '11px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              background: i === step ? 'var(--accent)' : i < step ? 'var(--green-light)' : 'var(--bg-secondary)',
              color: i === step ? '#fff' : i < step ? 'var(--green-dark)' : 'var(--text-muted)',
            }}>
              {i < step && <X size={10} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle', transform: 'rotate(45deg)' }} />}
              {s}
            </div>
          ))}
        </div>
      </div>

      {/* Content */}
      <div style={{ width: '100%', maxWidth: '560px', padding: '40px 24px 60px' }}>
        {step === 0 && (
          <StoreStep
            onNext={storeName => {
              setCompleted(c => ({ ...c, storeName }));
              setStep(1);
            }}
          />
        )}
        {step === 1 && (
          <FinanceStep
            onNext={() => {
              setCompleted(c => ({ ...c, financeConfig: true }));
              setStep(2);
            }}
            onBack={() => setStep(0)}
          />
        )}
        {step === 2 && (
          <ChannelStep
            onNext={channel => {
              setCompleted(c => ({ ...c, channel }));
              setStep(3);
            }}
            onBack={() => setStep(1)}
            onSelectedChannel={() => {}}
          />
        )}
        {step === 3 && (
          <ProductStep
            onNext={() => setStep(4)}
            onBack={() => setStep(2)}
          />
        )}
        {step === 4 && (
          <DoneStep
            completed={completed}
            onComplete={onComplete}
            onBack={() => setStep(3)}
          />
        )}
      </div>
    </div>
  );
}
