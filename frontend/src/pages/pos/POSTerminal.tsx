import { useState, useEffect, useCallback, useRef } from 'react';
import { Search, Plus, Minus, X, ShoppingCart, Loader2, User, Receipt } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

// ─── Types ──────────────────────────────────────────────────────

interface CartItem {
  variant_id: string;
  sku: string;
  name: string;
  quantity: number;
  unit_price_paise: number;
}

interface ProductResult {
  id: string;
  name: string;
  sku?: string;
  default_variant_id?: string;
  variants?: { id: string; sku: string; price_paise: number; name?: string }[];
  price_paise?: number;
}

interface Customer {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
}

type PaymentMethod = 'CASH' | 'CARD' | 'UPI';

interface POSTerminalProps {
  session: any;
  onSaleComplete: () => void;
}

// ─── Receipt Modal ───────────────────────────────────────────────

interface ReceiptModalProps {
  receipt: any;
  onClose: () => void;
}

function ReceiptModal({ receipt, onClose }: ReceiptModalProps) {
  const total = (receipt.total_paise || 0) / 100;
  const changeDue = (receipt.change_due_paise || 0) / 100;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: 'var(--bg-primary)', borderRadius: '16px', padding: '28px', width: '380px', maxWidth: '95vw' }}>
        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
          <Receipt size={32} style={{ color: 'var(--green-dark)', margin: '0 auto 8px' }} />
          <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>Sale Complete</div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>Receipt #{receipt.receipt_number}</div>
        </div>

        <div style={{ background: 'var(--bg-secondary)', borderRadius: '10px', padding: '14px', marginBottom: '16px' }}>
          {(receipt.line_items || []).map((item: any, i: number) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>{item.name || item.sku} × {item.quantity}</span>
              <span style={{ fontWeight: 600 }}>₹{((item.unit_price_paise * item.quantity) / 100).toFixed(2)}</span>
            </div>
          ))}
          <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '10px', marginTop: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', fontWeight: 700 }}>
              <span>Total</span>
              <span>₹{total.toFixed(2)}</span>
            </div>
            {changeDue > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--green-dark)', marginTop: '6px', fontWeight: 600 }}>
                <span>Change Due</span>
                <span>₹{changeDue.toFixed(2)}</span>
              </div>
            )}
          </div>
        </div>

        <button className="nx-btn primary" style={{ width: '100%', justifyContent: 'center' }} onClick={onClose}>
          New Sale
        </button>
      </div>
    </div>
  );
}

// ─── POSTerminal ─────────────────────────────────────────────────

export default function POSTerminal({ session, onSaleComplete }: POSTerminalProps) {
  const toast = useToast();

  // Product search
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<ProductResult[]>([]);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cart
  const [cart, setCart] = useState<CartItem[]>([]);

  // GST rate — TODO: fetch from store settings API
  const [gstRate, setGstRate] = useState(0.18);

  // Payment
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [amountTendered, setAmountTendered] = useState('');

  // Customer
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerResults, setCustomerResults] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerSearching, setCustomerSearching] = useState(false);

  // Checkout
  const [checkingOut, setCheckingOut] = useState(false);
  const [receipt, setReceipt] = useState<any>(null);

  // ─── Product search (debounced) ──────────────────────────────

  const searchProducts = useCallback(async (q: string) => {
    if (!q.trim()) { setProducts([]); return; }
    setSearching(true);
    try {
      const res: any = await api.products.list({ search: q, is_active: true, page_size: 12 });
      setProducts(res.results || res || []);
    } catch {
      setProducts([]);
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => searchProducts(query), 300);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [query, searchProducts]);

  // ─── Customer lookup (debounced) ─────────────────────────────

  const searchCustomers = useCallback(async (q: string) => {
    if (!q.trim()) { setCustomerResults([]); return; }
    setCustomerSearching(true);
    try {
      const res: any = await api.customers.lookup(q);
      setCustomerResults(res.results || (Array.isArray(res) ? res : [res]) || []);
    } catch {
      setCustomerResults([]);
    } finally {
      setCustomerSearching(false);
    }
  }, []);

  const customerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (customerTimer.current) clearTimeout(customerTimer.current);
    customerTimer.current = setTimeout(() => searchCustomers(customerQuery), 300);
    return () => { if (customerTimer.current) clearTimeout(customerTimer.current); };
  }, [customerQuery, searchCustomers]);

  // ─── Cart operations ─────────────────────────────────────────

  const addToCart = (product: ProductResult) => {
    const variant = product.variants?.[0];
    const variantId = variant?.id || product.default_variant_id || product.id;
    const sku = variant?.sku || product.sku || '';
    const pricePaise = variant?.price_paise ?? product.price_paise ?? 0;
    const name = product.name + (variant?.name ? ` — ${variant.name}` : '');

    setCart(prev => {
      const idx = prev.findIndex(i => i.variant_id === variantId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { variant_id: variantId, sku, name, quantity: 1, unit_price_paise: pricePaise }];
    });
  };

  const updateQty = (variantId: string, delta: number) => {
    setCart(prev => prev
      .map(i => {
        if (i.variant_id !== variantId) return i;
        const maxQty = (i as any).stock ?? (i as any).available_qty ?? 999;
        const newQty = Math.min(i.quantity + delta, delta > 0 ? maxQty : Infinity);
        return { ...i, quantity: newQty };
      })
      .filter(i => i.quantity > 0)
    );
  };

  const removeItem = (variantId: string) => {
    setCart(prev => prev.filter(i => i.variant_id !== variantId));
  };

  // ─── Totals ──────────────────────────────────────────────────

  const subtotalPaise = cart.reduce((s, i) => s + i.unit_price_paise * i.quantity, 0);
  const gstPaise = Math.round(subtotalPaise * gstRate);
  const totalPaise = subtotalPaise + gstPaise;
  const tenderedPaise = Math.round(parseFloat(amountTendered || '0') * 100);
  const changeDuePaise = paymentMethod === 'CASH' ? Math.max(0, tenderedPaise - totalPaise) : 0;

  // ─── Checkout ────────────────────────────────────────────────

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    if (paymentMethod === 'CASH' && tenderedPaise < totalPaise) {
      toast.error('Insufficient cash tendered');
      return;
    }
    setCheckingOut(true);
    try {
      const body: any = {
        session_id: session.id,
        line_items: cart.map(i => ({
          variant_id: i.variant_id,
          quantity: i.quantity,
          unit_price_paise: i.unit_price_paise,
        })),
        payment_method: paymentMethod,
      };
      if (paymentMethod === 'CASH' && amountTendered) {
        body.amount_tendered_paise = tenderedPaise;
      }
      if (selectedCustomer) {
        body.customer_id = selectedCustomer.id;
      }

      const result: any = await api.pos.createSale(body);
      setReceipt(result);
      setCart([]);
      setAmountTendered('');
      setSelectedCustomer(null);
      setCustomerQuery('');
      setQuery('');
      setProducts([]);
      onSaleComplete();
    } catch (err: any) {
      toast.error(err?.message || 'Checkout failed');
    } finally {
      setCheckingOut(false);
    }
  };

  // ─── Render ──────────────────────────────────────────────────

  const INPUT_STYLE: React.CSSProperties = {
    width: '100%', padding: '9px 12px 9px 36px', border: '1px solid var(--border-light)',
    borderRadius: '8px', fontSize: '13px', background: 'var(--bg-primary)',
    color: 'var(--text-primary)', boxSizing: 'border-box',
  };

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: '16px', alignItems: 'start' }}>

        {/* ── Left: Product Search ── */}
        <div className="nx-card" style={{ padding: '20px' }}>
          <div style={{ fontSize: '14px', fontWeight: 700, marginBottom: '14px', color: 'var(--text-primary)' }}>Products</div>

          {/* Search bar */}
          <div style={{ position: 'relative', marginBottom: '16px' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Search by name or scan barcode..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              style={INPUT_STYLE}
              autoFocus
            />
            {searching && <Loader2 size={14} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', animation: 'spin 1s linear infinite' }} />}
          </div>

          {/* Product grid */}
          {searching && products.length === 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
              {[...Array(6)].map((_, i) => (
                <div key={i} className="nx-skeleton" style={{ height: '80px', borderRadius: '10px' }} />
              ))}
            </div>
          ) : products.length === 0 && query ? (
            <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
              No products found for "{query}"
            </div>
          ) : products.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--text-muted)', fontSize: '13px' }}>
              <Search size={28} style={{ opacity: 0.25, margin: '0 auto 8px' }} />
              Search for a product to add to the cart
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
              {products.map(p => {
                const pricePaise = p.variants?.[0]?.price_paise ?? p.price_paise ?? 0;
                return (
                  <button
                    key={p.id}
                    onClick={() => addToCart(p)}
                    style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-light)', borderRadius: '10px', padding: '12px', cursor: 'pointer', textAlign: 'left', transition: 'border-color 0.15s' }}
                    onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--accent)')}
                    onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--border-light)')}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', lineHeight: 1.3 }}>{p.name}</div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--accent)' }}>₹{(pricePaise / 100).toFixed(2)}</div>
                    <div style={{ marginTop: '8px' }}>
                      <span style={{ fontSize: '10px', background: 'var(--green-light)', color: 'var(--green-dark)', padding: '2px 7px', borderRadius: '4px', fontWeight: 600 }}>Add</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Right: Cart ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="nx-card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
              <ShoppingCart size={16} style={{ color: 'var(--accent)' }} />
              <div style={{ fontSize: '14px', fontWeight: 700 }}>Cart ({cart.length})</div>
            </div>

            {cart.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 16px', color: 'var(--text-muted)', fontSize: '12px' }}>
                <ShoppingCart size={24} style={{ opacity: 0.2, margin: '0 auto 6px' }} />
                Cart is empty
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '280px', overflowY: 'auto' }}>
                {cart.map(item => (
                  <div key={item.variant_id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px', background: 'var(--bg-secondary)', borderRadius: '8px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>₹{(item.unit_price_paise / 100).toFixed(2)} each</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button onClick={() => updateQty(item.variant_id, -1)} style={{ width: '22px', height: '22px', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
                        <Minus size={11} />
                      </button>
                      <span style={{ fontSize: '13px', fontWeight: 700, minWidth: '18px', textAlign: 'center' }}>{item.quantity}</span>
                      <button onClick={() => updateQty(item.variant_id, 1)} style={{ width: '22px', height: '22px', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
                        <Plus size={11} />
                      </button>
                    </div>
                    <div style={{ fontSize: '12px', fontWeight: 700, minWidth: '56px', textAlign: 'right' }}>
                      ₹{((item.unit_price_paise * item.quantity) / 100).toFixed(2)}
                    </div>
                    <button onClick={() => removeItem(item.variant_id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '2px' }}>
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Totals */}
            {cart.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '12px', marginTop: '12px', fontSize: '13px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  <span>Subtotal</span><span>₹{(subtotalPaise / 100).toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                  <span>GST ({Math.round(gstRate * 100)}%)</span><span>₹{(gstPaise / 100).toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '15px' }}>
                  <span>Total</span><span>₹{(totalPaise / 100).toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Payment */}
          {cart.length > 0 && (
            <div className="nx-card" style={{ padding: '20px' }}>
              <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '12px' }}>Payment</div>

              {/* Method selector */}
              <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
                {(['CASH', 'CARD', 'UPI'] as PaymentMethod[]).map(m => (
                  <button key={m} onClick={() => setPaymentMethod(m)}
                    style={{ flex: 1, padding: '7px 4px', borderRadius: '8px', border: '2px solid', fontSize: '12px', fontWeight: 600, cursor: 'pointer', background: paymentMethod === m ? 'var(--accent)' : 'var(--bg-secondary)', borderColor: paymentMethod === m ? 'var(--accent)' : 'var(--border-light)', color: paymentMethod === m ? '#fff' : 'var(--text-secondary)', transition: 'all 0.15s' }}>
                    {m}
                  </button>
                ))}
              </div>

              {/* Cash tendered */}
              {paymentMethod === 'CASH' && (
                <div style={{ marginBottom: '10px' }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '5px' }}>Amount Tendered (₹)</label>
                  <input type="number" value={amountTendered} onChange={e => setAmountTendered(e.target.value)} placeholder="0.00"
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--border-light)', borderRadius: '8px', fontSize: '13px', background: 'var(--bg-primary)', color: 'var(--text-primary)', boxSizing: 'border-box' }} />
                  {amountTendered && tenderedPaise >= totalPaise && (
                    <div style={{ marginTop: '6px', fontSize: '12px', fontWeight: 700, color: 'var(--green-dark)' }}>
                      Change Due: ₹{(changeDuePaise / 100).toFixed(2)}
                    </div>
                  )}
                  {amountTendered && tenderedPaise < totalPaise && (
                    <div style={{ marginTop: '6px', fontSize: '12px', fontWeight: 700, color: 'var(--red-dark)' }}>
                      Short by: ₹{((totalPaise - tenderedPaise) / 100).toFixed(2)}
                    </div>
                  )}
                </div>
              )}

              {/* Customer lookup */}
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '5px' }}>Customer (optional)</label>
                {selectedCustomer ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', background: 'var(--green-light)', borderRadius: '8px', fontSize: '12px' }}>
                    <User size={13} style={{ color: 'var(--green-dark)' }} />
                    <span style={{ flex: 1, fontWeight: 600, color: 'var(--green-dark)' }}>{selectedCustomer.name || selectedCustomer.email}</span>
                    <button onClick={() => { setSelectedCustomer(null); setCustomerQuery(''); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--green-dark)' }}><X size={13} /></button>
                  </div>
                ) : (
                  <div style={{ position: 'relative' }}>
                    <User size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input type="text" value={customerQuery} onChange={e => setCustomerQuery(e.target.value)} placeholder="Name, email, or phone"
                      style={{ ...INPUT_STYLE, paddingLeft: '30px' }} />
                    {customerSearching && <Loader2 size={13} style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />}
                    {customerResults.length > 0 && (
                      <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--bg-primary)', border: '1px solid var(--border-light)', borderRadius: '8px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)', zIndex: 50, marginTop: '4px' }}>
                        {customerResults.map(c => (
                          <button key={c.id} onClick={() => { setSelectedCustomer(c); setCustomerQuery(''); setCustomerResults([]); }}
                            style={{ width: '100%', textAlign: 'left', padding: '9px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', color: 'var(--text-primary)', borderBottom: '1px solid var(--border-light)' }}>
                            <div style={{ fontWeight: 600 }}>{c.name || '—'}</div>
                            <div style={{ color: 'var(--text-muted)' }}>{c.email || c.phone}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Checkout button */}
              <button
                className="nx-btn primary"
                style={{ width: '100%', justifyContent: 'center', fontSize: '14px', padding: '10px', opacity: cart.length === 0 ? 0.5 : 1 }}
                onClick={handleCheckout}
                disabled={cart.length === 0 || checkingOut}
              >
                {checkingOut ? <Loader2 size={14} className="animate-spin" /> : null}
                Checkout — ₹{(totalPaise / 100).toFixed(2)}
              </button>
            </div>
          )}
        </div>
      </div>

      {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}
