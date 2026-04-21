import { useState, useEffect } from 'react';
import { X, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Types ─────────────────────────────────────────────────────────────────────

interface CreateCustomerModalProps {
  onClose: () => void;
  onCreated: (customer: any) => void;
}

interface FormState {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  company_name: string;
  gstin: string;
  shipping_line1: string;
  shipping_city: string;
  shipping_state: string;
  shipping_pincode: string;
  shipping_country: string;
}

const INITIAL_FORM: FormState = {
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  company_name: '',
  gstin: '',
  shipping_line1: '',
  shipping_city: '',
  shipping_state: '',
  shipping_pincode: '',
  shipping_country: 'India',
};

// ─── Validation helpers ─────────────────────────────────────────────────────────

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidPhone(phone: string): boolean {
  return /^\d{10}$/.test(phone.replace(/\s+/g, ''));
}

// ─── CreateCustomerModal ────────────────────────────────────────────────────────

export default function CreateCustomerModal({ onClose, onCreated }: CreateCustomerModalProps) {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const { success, error: toastError } = useToast();

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const setF = (key: keyof FormState, value: string) => {
    setForm(prev => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors(prev => ({ ...prev, [key]: undefined }));
  };

  const validate = (): boolean => {
    const next: Partial<Record<keyof FormState, string>> = {};

    if (!form.first_name.trim()) next.first_name = 'First name is required';
    if (!form.last_name.trim()) next.last_name = 'Last name is required';

    if (!form.email.trim()) {
      next.email = 'Email is required';
    } else if (!isValidEmail(form.email)) {
      next.email = 'Enter a valid email address';
    }

    if (!form.phone.trim()) {
      next.phone = 'Phone is required';
    } else if (!isValidPhone(form.phone)) {
      next.phone = 'Enter a valid 10-digit phone number';
    }

    if (form.gstin && form.gstin.trim().length !== 15) {
      next.gstin = 'GSTIN must be exactly 15 characters';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.replace(/\s+/g, ''),
      };

      if (form.company_name.trim()) payload.company_name = form.company_name.trim();
      if (form.gstin.trim()) payload.gstin = form.gstin.trim().toUpperCase();

      // Build default_shipping_address if any address field filled
      const hasAddress = form.shipping_line1.trim() || form.shipping_city.trim() ||
        form.shipping_state.trim() || form.shipping_pincode.trim();
      if (hasAddress) {
        payload.default_shipping_address = {
          line1: form.shipping_line1.trim(),
          city: form.shipping_city.trim(),
          state: form.shipping_state.trim(),
          pincode: form.shipping_pincode.trim(),
          country: form.shipping_country.trim() || 'India',
        };
      }

      const created = await api.customers.create(payload);
      success(`Customer ${form.first_name} ${form.last_name} created`);
      onCreated(created);
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.response?.data?.email?.[0] || 'Failed to create customer';
      toastError(msg);
    } finally {
      setSaving(false);
    }
  };

  const field = (
    label: string,
    key: keyof FormState,
    opts?: { type?: string; placeholder?: string; required?: boolean; maxLength?: number }
  ) => (
    <div>
      <label className="nx-label">
        {label}{opts?.required && <span style={{ color: 'var(--red)', marginLeft: 2 }}>*</span>}
      </label>
      <input
        type={opts?.type || 'text'}
        value={form[key]}
        onChange={e => setF(key, e.target.value)}
        className="nx-input"
        placeholder={opts?.placeholder}
        maxLength={opts?.maxLength}
        style={errors[key] ? { borderColor: 'var(--red)' } : undefined}
      />
      {errors[key] && (
        <div style={{ color: 'var(--red)', fontSize: 11, marginTop: 3 }}>{errors[key]}</div>
      )}
    </div>
  );

  return (
    /* Overlay */
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Card */}
      <div style={{
        background: 'var(--bg)',
        borderRadius: 'var(--radius)',
        width: '100%',
        maxWidth: 560,
        maxHeight: '90vh',
        overflowY: 'auto',
        boxShadow: 'var(--shadow-lg)',
        display: 'flex',
        flexDirection: 'column',
      }}>
        {/* Modal header */}
        <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--border-light)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>New Customer</h3>
          <button onClick={onClose} className="icon-btn"><X size={15} /></button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* Basic info */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 12, letterSpacing: '0.06em' }}>
              Basic Info
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {field('First Name', 'first_name', { placeholder: 'Rahul', required: true })}
                {field('Last Name', 'last_name', { placeholder: 'Sharma', required: true })}
              </div>
              {field('Email', 'email', { type: 'email', placeholder: 'rahul@example.com', required: true })}
              {field('Phone', 'phone', { placeholder: '9876543210 (10 digits)', required: true })}
            </div>
          </div>

          {/* B2B */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 12, letterSpacing: '0.06em' }}>
              B2B (optional)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {field('Company Name', 'company_name', { placeholder: 'Acme Pvt Ltd' })}
              {field('GSTIN', 'gstin', { placeholder: '27AABCU9603R1ZX', maxLength: 15 })}
            </div>
          </div>

          {/* Shipping address */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 12, letterSpacing: '0.06em' }}>
              Shipping Address (optional)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {field('Address Line 1', 'shipping_line1', { placeholder: '42, MG Road' })}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {field('City', 'shipping_city', { placeholder: 'Mumbai' })}
                {field('State', 'shipping_state', { placeholder: 'Maharashtra' })}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                {field('Pincode', 'shipping_pincode', { placeholder: '400001', maxLength: 6 })}
                {field('Country', 'shipping_country', { placeholder: 'India' })}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding: '14px 24px', borderTop: '1px solid var(--border-light)', display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button onClick={onClose} className="nx-btn">Cancel</button>
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="nx-btn nx-btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: saving ? 0.7 : 1 }}
          >
            {saving && <Loader2 size={13} className="animate-spin" />}
            {saving ? 'Creating…' : 'Create Customer'}
          </button>
        </div>
      </div>
    </div>
  );
}
