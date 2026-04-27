import { useState, useEffect, useCallback, useRef } from 'react';
import { X, Plus, Minus, Search, Loader2, ShoppingBag } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface CreateOrderModalProps {
  onClose: () => void;
  onCreated: (order: any) => void;
}

interface Customer {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
}

interface LineItem {
  variant_id?: number;
  product_name: string;
  sku: string;
  qty: number;
  unit_price_paise: number;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 8,
  border: '1px solid var(--border)',
  fontSize: 13,
  background: 'var(--bg)',
  boxSizing: 'border-box',
  outline: 'none',
};

const sectionLabelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  color: 'var(--text-muted)',
  marginBottom: 8,
  display: 'block',
};

const fieldGroupStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  marginBottom: 12,
};

const labelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--text-muted)',
};

export default function CreateOrderModal({ onClose, onCreated }: CreateOrderModalProps) {
  const { toast, toastError } = useToast() as any;

  const [customerQuery, setCustomerQuery] = useState('');
  const [customerResults, setCustomerResults] = useState<Customer[]>([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [customerLookupLoading, setCustomerLookupLoading] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [country, setCountry] = useState('India');

  const [productQuery, setProductQuery] = useState('');
  const [productResults, setProductResults] = useState<any[]>([]);
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [productSearchLoading, setProductSearchLoading] = useState(false);

  const [lineItems, setLineItems] = useState<LineItem[]>([]);

  const [channel, setChannel] = useState('MANUAL');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);

  // GST rate — TODO: fetch from store settings API
  const [gstRate] = useState(0.18);

  const customerDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const productDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customerDropdownRef = useRef<HTMLDivElement>(null);
  const productDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(e.target as Node)) {
        setShowCustomerDropdown(false);
      }
      if (productDropdownRef.current && !productDropdownRef.current.contains(e.target as Node)) {
        setShowProductDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const lookupCustomers = useCallback((q: string) => {
    if (!q.trim()) {
      setCustomerResults([]);
      setShowCustomerDropdown(false);
      return;
    }
    setCustomerLookupLoading(true);
    api.customers.lookup(q)
      .then((res: any) => {
        setCustomerResults(res.results || []);
        setShowCustomerDropdown(true);
      })
      .catch(() => setCustomerResults([]))
      .finally(() => setCustomerLookupLoading(false));
  }, []);

  const handleCustomerQueryChange = (value: string) => {
    setCustomerQuery(value);
    if (customerDebounceRef.current) clearTimeout(customerDebounceRef.current);
    customerDebounceRef.current = setTimeout(() => lookupCustomers(value), 400);
  };

  const selectCustomer = (c: Customer) => {
    setFirstName(c.first_name);
    setLastName(c.last_name);
    setPhone(c.phone);
    setEmail(c.email);
    setCustomerQuery(`${c.first_name} ${c.last_name}`);
    setShowCustomerDropdown(false);
    setCustomerResults([]);
  };

  const searchProducts = useCallback((q: string) => {
    if (!q.trim()) {
      setProductResults([]);
      setShowProductDropdown(false);
      return;
    }
    setProductSearchLoading(true);
    api.products.list({ search: q, is_active: true, page_size: 8 })
      .then((res: any) => {
        const items = res.results || res || [];
        setProductResults(items);
        setShowProductDropdown(true);
      })
      .catch(() => setProductResults([]))
      .finally(() => setProductSearchLoading(false));
  }, []);

  const handleProductQueryChange = (value: string) => {
    setProductQuery(value);
    if (productDebounceRef.current) clearTimeout(productDebounceRef.current);
    productDebounceRef.current = setTimeout(() => searchProducts(value), 400);
  };

  const addProductToItems = (product: any) => {
    const variant = product.variants && product.variants[0];
    const newItem: LineItem = {
      variant_id: variant?.id,
      product_name: product.name,
      sku: variant?.sku || '',
      qty: 1,
      unit_price_paise: variant?.price || 0,
    };
    setLineItems(prev => [...prev, newItem]);
    setProductQuery('');
    setShowProductDropdown(false);
    setProductResults([]);
  };

  const updateItemQty = (index: number, delta: number) => {
    setLineItems(prev => prev.map((item, i) => {
      if (i !== index) return item;
      const newQty = Math.max(1, item.qty + delta);
      return { ...item, qty: newQty };
    }));
  };

  const updateItemPrice = (index: number, value: string) => {
    const rupeesFloat = parseFloat(value) || 0;
    const paise = Math.round(rupeesFloat * 100);
    setLineItems(prev => prev.map((item, i) =>
      i === index ? { ...item, unit_price_paise: paise } : item
    ));
  };

  const removeItem = (index: number) => {
    setLineItems(prev => prev.filter((_, i) => i !== index));
  };

  const subtotalPaise = lineItems.reduce((sum, item) => sum + item.qty * item.unit_price_paise, 0);
  const gstPaise = Math.round(subtotalPaise * gstRate);
  const grandTotalPaise = subtotalPaise + gstPaise;

  const phoneValid = /^\d{10}$/.test(phone);
  const pincodeValid = /^\d{6}$/.test(pincode);
  const isSubmitEnabled =
    firstName.trim() &&
    phone.trim() &&
    phoneValid &&
    lineItems.length > 0 &&
    addressLine1.trim() &&
    city.trim() &&
    pincode.trim() &&
    pincodeValid;

  const handleSubmit = async () => {
    if (!isSubmitEnabled || submitting) return;
    setSubmitting(true);
    try {
      const payload = {
        customer: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone: phone.trim(),
          email: email.trim(),
        },
        shipping_address: {
          address_line_1: addressLine1.trim(),
          address_line_2: addressLine2.trim(),
          city: city.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
          country: country.trim(),
        },
        channel,
        payment_method: paymentMethod,
        line_items: lineItems.map(i => ({
          variant_id: i.variant_id,
          product_name: i.product_name,
          sku: i.sku,
          quantity: i.qty,
          unit_price: i.unit_price_paise,
        })),
        notes: notes.trim(),
      };
      const result = await api.orders.create(payload);
      toast('Order created successfully');
      onCreated(result);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.message || 'Failed to create order';
      toastError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--bg)',
          borderRadius: 'var(--radius)',
          boxShadow: 'var(--shadow-lg)',
          width: 860,
          maxWidth: '95vw',
          maxHeight: '90vh',
          overflow: 'auto',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            padding: '20px 24px 0 24px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShoppingBag size={20} style={{ color: 'var(--primary, #6366f1)' }} />
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>
                Create Manual Order
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                Fill in customer, items and payment details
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
              color: 'var(--text-muted)',
              borderRadius: 6,
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 24,
            padding: 24,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div>
              <span style={sectionLabelStyle}>Customer</span>

              <div style={{ position: 'relative', marginBottom: 12 }} ref={customerDropdownRef}>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Search customer by name or phone..."
                    value={customerQuery}
                    onChange={e => handleCustomerQueryChange(e.target.value)}
                    style={{ ...inputStyle, paddingLeft: 32 }}
                  />
                  {customerLookupLoading && (
                    <Loader2
                      size={14}
                      style={{
                        position: 'absolute',
                        right: 10,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        animation: 'spin 1s linear infinite',
                        color: 'var(--text-muted)',
                      }}
                    />
                  )}
                </div>
                {showCustomerDropdown && customerResults.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      zIndex: 10,
                      background: 'var(--bg)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      boxShadow: 'var(--shadow-lg)',
                      maxHeight: 200,
                      overflow: 'auto',
                      marginTop: 4,
                    }}
                  >
                    {customerResults.map(c => (
                      <div
                        key={c.id}
                        onClick={() => selectCustomer(c)}
                        style={{
                          padding: '8px 12px',
                          cursor: 'pointer',
                          borderBottom: '1px solid var(--border)',
                          fontSize: 13,
                        }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')}
                        onMouseLeave={e => (e.currentTarget.style.background = '#fff')}
                      >
                        <div style={{ fontWeight: 500 }}>
                          {c.first_name} {c.last_name}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.phone}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>First Name *</label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={e => setFirstName(e.target.value)}
                    placeholder="First name"
                    style={inputStyle}
                  />
                </div>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Last Name</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={e => setLastName(e.target.value)}
                    placeholder="Last name"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Phone * (10 digits)</label>
                <input
                  type="text"
                  value={phone}
                  onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                  style={{
                    ...inputStyle,
                    borderColor: phone && !phoneValid ? '#ef4444' : 'var(--border)',
                  }}
                />
                {phone && !phoneValid && (
                  <span style={{ fontSize: 11, color: '#ef4444' }}>Must be exactly 10 digits</span>
                )}
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="customer@example.com"
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <span style={sectionLabelStyle}>Shipping Address</span>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Address Line 1 *</label>
                <input
                  type="text"
                  value={addressLine1}
                  onChange={e => setAddressLine1(e.target.value)}
                  placeholder="Street, building, flat no."
                  style={inputStyle}
                />
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Address Line 2</label>
                <input
                  type="text"
                  value={addressLine2}
                  onChange={e => setAddressLine2(e.target.value)}
                  placeholder="Landmark, area (optional)"
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>City *</label>
                  <input
                    type="text"
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    placeholder="City"
                    style={inputStyle}
                  />
                </div>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>State</label>
                  <input
                    type="text"
                    value={state}
                    onChange={e => setState(e.target.value)}
                    placeholder="State"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Pincode * (6 digits)</label>
                  <input
                    type="text"
                    value={pincode}
                    onChange={e => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="400001"
                    style={{
                      ...inputStyle,
                      borderColor: pincode && !pincodeValid ? '#ef4444' : 'var(--border)',
                    }}
                  />
                  {pincode && !pincodeValid && (
                    <span style={{ fontSize: 11, color: '#ef4444' }}>Must be 6 digits</span>
                  )}
                </div>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Country</label>
                  <input
                    type="text"
                    value={country}
                    onChange={e => setCountry(e.target.value)}
                    placeholder="India"
                    style={inputStyle}
                  />
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div>
              <span style={sectionLabelStyle}>Line Items</span>

              <div style={{ position: 'relative', marginBottom: 12 }} ref={productDropdownRef}>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Search products to add..."
                    value={productQuery}
                    onChange={e => handleProductQueryChange(e.target.value)}
                    style={{ ...inputStyle, paddingLeft: 32 }}
                  />
                  {productSearchLoading && (
                    <Loader2
                      size={14}
                      style={{
                        position: 'absolute',
                        right: 10,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        animation: 'spin 1s linear infinite',
                        color: 'var(--text-muted)',
                      }}
                    />
                  )}
                </div>
                {showProductDropdown && productResults.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      zIndex: 10,
                      background: 'var(--bg)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      boxShadow: 'var(--shadow-lg)',
                      maxHeight: 200,
                      overflow: 'auto',
                      marginTop: 4,
                    }}
                  >
                    {productResults.map((p: any) => {
                      const variant = p.variants && p.variants[0];
                      return (
                        <div
                          key={p.id}
                          onClick={() => addProductToItems(p)}
                          style={{
                            padding: '8px 12px',
                            cursor: 'pointer',
                            borderBottom: '1px solid var(--border)',
                            fontSize: 13,
                          }}
                          onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')}
                          onMouseLeave={e => (e.currentTarget.style.background = '#fff')}
                        >
                          <div style={{ fontWeight: 500 }}>
                            {p.name}
                          </div>
                          {variant && (
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {variant.sku}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {lineItems.length > 0 ? (
                <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
                        <th style={{ textAlign: 'left', padding: '6px 10px', fontWeight: 600, color: 'var(--text-muted)' }}>Product</th>
                        <th style={{ textAlign: 'center', padding: '6px 8px', fontWeight: 600, color: 'var(--text-muted)' }}>Qty</th>
                        <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 600, color: 'var(--text-muted)' }}>Price</th>
                        <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 600, color: 'var(--text-muted)' }}>Total</th>
                        <th style={{ padding: '6px 6px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lineItems.map((item, i) => {
                        const lineTotalPaise = item.qty * item.unit_price_paise;
                        return (
                          <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                            <td style={{ padding: '8px 10px' }}>
                              <div
                                style={{
                                  fontWeight: 500,
                                  maxWidth: 130,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                                title={item.product_name}
                              >
                                {item.product_name}
                              </div>
                              {item.sku && (
                                <div style={{ fontSize: 10, fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                                  {item.sku}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '8px', textAlign: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'center' }}>
                                <button
                                  onClick={() => updateItemQty(i, -1)}
                                  style={{
                                    width: 22,
                                    height: 22,
                                    borderRadius: 4,
                                    border: '1px solid var(--border)',
                                    background: 'var(--bg)',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    padding: 0,
                                  }}
                                >
                                  <Minus size={10} />
                                </button>
                                <span style={{ minWidth: 20, textAlign: 'center', fontWeight: 600 }}>
                                  {item.qty}
                                </span>
                                <button
                                  onClick={() => updateItemQty(i, 1)}
                                  style={{
                                    width: 22,
                                    height: 22,
                                    borderRadius: 4,
                                    border: '1px solid var(--border)',
                                    background: 'var(--bg)',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    padding: 0,
                                  }}
                                >
                                  <Plus size={10} />
                                </button>
                              </div>
                            </td>
                            <td style={{ padding: '8px', textAlign: 'right' }}>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={(item.unit_price_paise / 100).toFixed(2)}
                                onChange={e => updateItemPrice(i, e.target.value)}
                                style={{
                                  width: 72,
                                  padding: '4px 6px',
                                  borderRadius: 6,
                                  border: '1px solid var(--border)',
                                  fontSize: 12,
                                  textAlign: 'right',
                                  background: 'var(--bg)',
                                }}
                              />
                            </td>
                            <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>
                              ₹{(lineTotalPaise / 100).toFixed(2)}
                            </td>
                            <td style={{ padding: '8px 6px', textAlign: 'center' }}>
                              <button
                                onClick={() => removeItem(i)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  cursor: 'pointer',
                                  color: '#ef4444',
                                  display: 'flex',
                                  alignItems: 'center',
                                  padding: 2,
                                  borderRadius: 4,
                                }}
                              >
                                <X size={13} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  <div
                    style={{
                      padding: '10px 12px',
                      background: 'var(--bg)',
                      borderTop: '1px solid var(--border)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ color: 'var(--text-muted)' }}>Subtotal</span>
                      <span>₹{(subtotalPaise / 100).toFixed(2)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ color: 'var(--text-muted)' }}>GST (18%)</span>
                      <span>₹{(gstPaise / 100).toFixed(2)}</span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontWeight: 700,
                        fontSize: 13,
                        borderTop: '1px solid var(--border)',
                        paddingTop: 6,
                        marginTop: 4,
                      }}
                    >
                      <span>Grand Total</span>
                      <span>₹{(grandTotalPaise / 100).toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    border: '1px dashed var(--border)',
                    borderRadius: 8,
                    padding: '24px 16px',
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: 13,
                  }}
                >
                  Search and add at least one product
                </div>
              )}
            </div>

            <div>
              <span style={sectionLabelStyle}>Payment & Channel</span>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Sales Channel</label>
                <select
                  value={channel}
                  onChange={e => setChannel(e.target.value)}
                  style={{ ...inputStyle, cursor: 'pointer' }}
                >
                  <option value="MANUAL">MANUAL</option>
                  <option value="SHOPIFY">SHOPIFY</option>
                  <option value="WEBSITE">WEBSITE</option>
                  <option value="AMAZON">AMAZON</option>
                  <option value="FLIPKART">FLIPKART</option>
                </select>
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Payment Method</label>
                <div style={{ display: 'flex', gap: 20, paddingTop: 4 }}>
                  {['COD', 'Prepaid'].map(method => (
                    <label
                      key={method}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                        fontSize: 13,
                        fontWeight: paymentMethod === method ? 600 : 400,
                      }}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={method}
                        checked={paymentMethod === method}
                        onChange={() => setPaymentMethod(method)}
                        style={{ cursor: 'pointer' }}
                      />
                      {method}
                    </label>
                  ))}
                </div>
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Notes (optional)</label>
                <textarea
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Internal notes about this order..."
                  rows={2}
                  style={{
                    ...inputStyle,
                    resize: 'vertical',
                    fontFamily: 'inherit',
                    lineHeight: 1.5,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 12,
            padding: '16px 24px',
            borderTop: '1px solid var(--border)',
            flexShrink: 0,
          }}
        >
          <button
            onClick={onClose}
            style={{
              padding: '9px 20px',
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--bg)',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
              color: 'var(--text)',
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!isSubmitEnabled || submitting}
            style={{
              padding: '9px 20px',
              borderRadius: 8,
              border: 'none',
              background: isSubmitEnabled && !submitting ? 'var(--primary, #6366f1)' : 'var(--border)',
              color: isSubmitEnabled && !submitting ? '#fff' : 'var(--text-muted)',
              fontSize: 13,
              fontWeight: 600,
              cursor: isSubmitEnabled && !submitting ? 'pointer' : 'not-allowed',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              transition: 'background 0.15s',
            }}
          >
            {submitting && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
            {submitting ? 'Creating...' : 'Create Order'}
          </button>
        </div>
      </div>
    </div>
  );
}
