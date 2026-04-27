import { useState, useEffect } from 'react';
import { X, Truck, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import type { Carrier } from '../../types';

interface CreateShipmentModalProps {
  orderId: number;
  orderNumber: string;
  onClose: () => void;
  onCreated: (shipment: any) => void;
}

export default function CreateShipmentModal({
  orderId,
  orderNumber,
  onClose,
  onCreated,
}: CreateShipmentModalProps) {
  const { success: toast, error: toastError } = useToast();

  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [carriersLoading, setCarriersLoading] = useState(true);

  const [carrierId, setCarrierId] = useState('');
  const [serviceType, setServiceType] = useState('SURFACE');
  const [weight, setWeight] = useState('');
  const [lengthCm, setLengthCm] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [instructions, setInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.logistics.listCarriers();
        const list: Carrier[] = Array.isArray(data) ? data : data.results ?? [];
        setCarriers(list.filter((c) => c.is_active));
      } catch {
        toastError('Failed to load carriers');
      } finally {
        setCarriersLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const canSubmit = carrierId !== '' && weight !== '' && Number(weight) > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const hasDimensions =
        lengthCm !== '' && widthCm !== '' && heightCm !== '';
      const payload: Record<string, any> = {
        order_id: orderId,
        carrier_id: Number(carrierId),
        service_type: serviceType,
        weight_grams: Number(weight),
      };
      if (hasDimensions) {
        payload.dimensions = {
          length_cm: Number(lengthCm),
          width_cm: Number(widthCm),
          height_cm: Number(heightCm),
        };
      }
      if (instructions.trim()) {
        payload.instructions = instructions.trim();
      }
      const result = await api.logistics.createShipment(payload);
      const awb =
        result.awb_number || result.tracking_number || 'Pending';
      toast(`Shipment created · AWB: ${awb}`);
      onCreated(result);
    } catch {
      toastError('Failed to create shipment');
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '9px 12px',
    borderRadius: 8,
    border: '1px solid var(--border)',
    fontSize: 13,
    boxSizing: 'border-box',
    outline: 'none',
    background: 'var(--bg)',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--text-secondary, #6b7280)',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15,10,30,0.28)',
        backdropFilter: 'blur(3px)',
        WebkitBackdropFilter: 'blur(3px)',
        zIndex: 9000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          background: 'var(--bg)',
          borderRadius: 'var(--radius, 12px)',
          padding: 28,
          width: 460,
          maxWidth: '95vw',
          boxShadow: 'var(--shadow-lg, 0 20px 60px rgba(0,0,0,0.18))',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            marginBottom: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Truck size={20} style={{ color: 'var(--accent, #C8400A)' }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                Create Shipment
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary, #6b7280)', marginTop: 2 }}>
                Order #{orderNumber}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 4,
              display: 'flex',
              alignItems: 'center',
              color: 'var(--text-secondary, #6b7280)',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={labelStyle}>Carrier</label>
            {carriersLoading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    style={{
                      height: 36,
                      borderRadius: 8,
                      background: '#e5e7eb',
                      animation: 'pulse 1.4s ease-in-out infinite',
                    }}
                  />
                ))}
              </div>
            ) : (
              <select
                value={carrierId}
                onChange={(e) => setCarrierId(e.target.value)}
                required
                style={{ ...inputStyle, appearance: 'auto' }}
              >
                <option value="">Select a carrier…</option>
                {carriers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label style={labelStyle}>Service Type</label>
            <select
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value)}
              style={{ ...inputStyle, appearance: 'auto' }}
            >
              <option value="SURFACE">Surface</option>
              <option value="EXPRESS">Express</option>
              <option value="ECONOMY">Economy</option>
            </select>
          </div>

          <div>
            <label style={labelStyle}>Package Weight (grams)</label>
            <input
              type="number"
              min="1"
              placeholder="500"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              required
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Dimensions (cm)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {[
                { label: 'L', value: lengthCm, set: setLengthCm },
                { label: 'W', value: widthCm, set: setWidthCm },
                { label: 'H', value: heightCm, set: setHeightCm },
              ].map(({ label, value, set }) => (
                <div key={label} style={{ flex: 1 }}>
                  <input
                    type="number"
                    min="0"
                    placeholder={label}
                    value={value}
                    onChange={(e) => set(e.target.value)}
                    style={inputStyle}
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label style={labelStyle}>Instructions</label>
            <textarea
              rows={2}
              placeholder="Special handling instructions..."
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
            />
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                flex: 1,
                padding: '9px 16px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'transparent',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit || submitting}
              style={{
                flex: 1,
                padding: '9px 16px',
                borderRadius: 8,
                border: 'none',
                background: canSubmit && !submitting
                  ? 'var(--grad-sun-veggie, linear-gradient(135deg, #C8400A, #a855f7))'
                  : '#d1d5db',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                cursor: canSubmit && !submitting ? 'pointer' : 'not-allowed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                transition: 'opacity 0.15s',
              }}
            >
              {submitting ? (
                <>
                  <Loader2 size={14} style={{ animation: 'spin 0.7s linear infinite' }} />
                  Creating…
                </>
              ) : (
                <>
                  <Truck size={14} />
                  Create Shipment
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
