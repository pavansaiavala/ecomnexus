import { useState, useEffect, useRef } from 'react';
import { Loader2, Plus, Trash2, Upload, X, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import type { Product } from '../../types';

const inp = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: '7px',
  border: '1px solid var(--card-border)',
  fontSize: '13px',
  boxSizing: 'border-box' as const,
  fontFamily: 'var(--font)',
};

const STATUS_OPTIONS = [
  { value: 'ACTIVE',       label: 'Active' },
  { value: 'DRAFT',        label: 'Draft' },
  { value: 'ARCHIVED',     label: 'Archived' },
  { value: 'OUT_OF_STOCK', label: 'Out of Stock' },
];

function flattenCategories(cats: any[], depth = 0): { id: number; name: string }[] {
  const result: { id: number; name: string }[] = [];
  for (const c of cats) {
    result.push({ id: c.id, name: `${'— '.repeat(depth)}${c.name}` });
    if (c.children?.length) result.push(...flattenCategories(c.children, depth + 1));
  }
  return result;
}

// ─── Variant Image Upload ─────────────────────────────────────────────────────
function VariantImageUpload({ variant, onImageUploaded }: { variant: any; onImageUploaded: (url: string) => void }) {
  const [uploading, setUploading] = useState(false);
  const { error: toastError } = useToast();

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toastError('Please select an image file');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toastError('Image must be less than 5MB');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      if (variant.id) {
        formData.append('variant', String(variant.id));
      }
      formData.append('is_primary', 'false');
      
      const res = await fetch('/api/product-images/', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('nexus_access_token')}`,
        },
        body: formData,
      });
      
      if (res.ok) {
        const data = await res.json();
        onImageUploaded(data.image_url || data.url);
      } else {
        toastError('Failed to upload image');
      }
    } catch {
      toastError('Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  return (
    <label style={{ cursor: uploading ? 'not-allowed' : 'pointer', opacity: uploading ? 0.6 : 1 }}>
      {uploading ? (
        <Loader2 size={14} className="animate-spin" />
      ) : (
        <Upload size={14} />
      )}
      <input type="file" accept="image/*" onChange={handleFileSelect} style={{ display: 'none' }} disabled={uploading} />
    </label>
  );
}

export default function ProductFormModal({
  product,
  onClose,
  onSaved,
}: {
  product?: Product | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<{ id: number; name: string }[]>([]);
  const [activeTab, setActiveTab] = useState<'basic' | 'variants' | 'images' | 'seo'>('basic');
  const [productImages, setProductImages] = useState<any[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);

  const initialStatus = (): string => {
    const p = product as any;
    if (p?.status) return p.status;
    if (p?.is_active === false) return 'ARCHIVED';
    return p ? 'ACTIVE' : 'DRAFT';
  };

  const [form, setForm] = useState({
    name: product?.name || '',
    brand: (product as any)?.brand || '',
    hsn_code: (product as any)?.hsn_code || '',
    description: product?.description || '',
    status: initialStatus(),
    category: (product?.category as any)?.id || (product?.category as any) || '',
    tax_rate: (product as any)?.tax_rate || '',
    weight_grams: (product as any)?.weight_grams || '',
    // SEO fields
    meta_title: (product as any)?.meta_title || '',
    meta_description: (product as any)?.meta_description || '',
    slug: (product as any)?.slug || '',
    og_image: (product as any)?.og_image || '',
  });

  // SEO: debounce slug from name
  const slugTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [seoOpen, setSeoOpen] = useState(false);

  // Attribute-based variant generator state
  const [attrOpen, setAttrOpen] = useState(false);
  const [attributes, setAttributes] = useState<{ type: string; values: string }[]>([
    { type: 'Color', values: '' },
  ]);
  const addAttribute = () => setAttributes(a => [...a, { type: 'Size', values: '' }]);
  const removeAttribute = (i: number) => setAttributes(a => a.filter((_, idx) => idx !== i));
  const setAttrField = (i: number, k: 'type' | 'values', v: string) =>
    setAttributes(a => a.map((x, idx) => idx === i ? { ...x, [k]: v } : x));

  const generateCombinations = () => {
    const groups = attributes
      .map(a => a.values.split(',').map(v => v.trim()).filter(Boolean).map(v => `${a.type}:${v}`))
      .filter(g => g.length > 0);
    if (!groups.length) return;
    const cartesian = (arrays: string[][]): string[][] =>
      arrays.reduce<string[][]>((acc, curr) =>
        acc.flatMap(a => curr.map(b => [...a, b])), [[]]);
    const combos = cartesian(groups);
    const newVariants = combos.map(combo => ({
      sku: '',
      name: combo.join(' / '),
      price: '',
      compare_price: '',
      cost_price: '',
      weight_grams: '',
      barcode: '',
      stock_quantity: 0,
      is_active: true,
      images: [],
    }));
    setVariants(prev => {
      // Remove the default blank variant if it has no SKU
      const filtered = prev.filter(v => v.sku?.trim());
      return [...filtered, ...newVariants];
    });
  };

  const [variants, setVariants] = useState<any[]>(() => {
    const existing = (product as any)?.variants;
    if (existing?.length) return existing.map((v: any) => ({ 
      ...v, 
      price: v.price ? (v.price / 100).toFixed(2) : '', 
      compare_price: v.compare_at_price ? (v.compare_at_price / 100).toFixed(2) : '', 
      cost_price: v.cost_price ? (v.cost_price / 100).toFixed(2) : '', 
      weight_grams: v.weight_grams || v.weight || '',
      stock_quantity: v.stock_quantity || 0,
      images: v.images || [],
    }));
    return [{ 
      sku: '', 
      name: 'Default', 
      price: '', 
      compare_price: '', 
      cost_price: '', 
      weight_grams: '', 
      barcode: '',
      stock_quantity: 0,
      images: [],
    }];
  });

  const { success, error: toastError } = useToast();

  // Auto-generate slug from name with debounce (only when slug is empty or was auto-generated)
  const slugAutoRef = useRef(!(product as any)?.slug);
  useEffect(() => {
    if (!slugAutoRef.current) return;
    if (slugTimerRef.current) clearTimeout(slugTimerRef.current);
    slugTimerRef.current = setTimeout(() => {
      const generated = form.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      setForm(f => ({ ...f, slug: generated }));
    }, 400);
    return () => { if (slugTimerRef.current) clearTimeout(slugTimerRef.current); };
  }, [form.name]);

  useEffect(() => {
    api.products.listCategories()
      .then((d: any) => setCategories(((d as any).results || d || []).map((c: any) => ({ id: c.id, name: c.name }))))
      .catch(() => {});
  }, []);

  // Load product images if editing
  useEffect(() => {
    if (product?.id && activeTab === 'images') {
      setImagesLoading(true);
      fetch(`/api/product-images/?product=${product.id}`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('nexus_access_token')}` }
      })
        .then(res => res.json())
        .then(data => setProductImages(data.results || []))
        .catch(() => {})
        .finally(() => setImagesLoading(false));
    }
  }, [product?.id, activeTab]);

  const setField = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));
  const setVariantField = (idx: number, k: string, v: any) =>
    setVariants(prev => prev.map((vv, i) => (i === idx ? { ...vv, [k]: v } : vv)));
  const addVariant = () =>
    setVariants(prev => [...prev, { 
      sku: '', 
      name: '', 
      price: '', 
      compare_price: '', 
      cost_price: '', 
      weight_grams: '', 
      barcode: '',
      stock_quantity: 0,
      images: [],
    }]);
  const removeVariant = (idx: number) => {
    if (variants.length > 1) setVariants(prev => prev.filter((_, i) => i !== idx));
  };

  const handleVariantImageUpload = (variantIdx: number, imageUrl: string) => {
    setVariants(prev => prev.map((v, i) => 
      i === variantIdx ? { ...v, images: [...(v.images || []), imageUrl] } : v
    ));
  };

  const handleProductImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !product?.id) return;
    
    const formData = new FormData();
    formData.append('image', file);
    formData.append('product', String(product.id));
    formData.append('is_primary', String(productImages.length === 0));
    
    try {
      const res = await fetch('/api/product-images/', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('nexus_access_token')}` },
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        setProductImages(prev => [...prev, data]);
        success('Image uploaded');
      }
    } catch {
      toastError('Failed to upload image');
    }
  };

  const handleDeleteImage = async (imageId: number) => {
    try {
      await fetch(`/api/product-images/${imageId}/`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('nexus_access_token')}` },
      });
      setProductImages(prev => prev.filter(img => img.id !== imageId));
      success('Image deleted');
    } catch {
      toastError('Failed to delete image');
    }
  };

  const handleSetPrimaryImage = async (imageId: number) => {
    try {
      await fetch(`/api/product-images/${imageId}/set_primary/`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('nexus_access_token')}` },
      });
      setProductImages(prev => prev.map(img => ({ 
        ...img, 
        is_primary: img.id === imageId 
      })));
      success('Primary image updated');
    } catch {
      toastError('Failed to update primary image');
    }
  };

  const handleSubmit = async () => {
    if (!form.name.trim()) { toastError('Product name is required'); return; }
    if (!variants[0]?.sku?.trim()) { toastError('At least one variant with SKU is required'); return; }
    setSaving(true);
    try {
      const isActive = form.status === 'ACTIVE';
      const productPayload: any = {
        name: form.name,
        brand: form.brand,
        hsn_code: form.hsn_code,
        description: form.description,
        is_active: isActive,
        status: form.status,
        category: form.category || null,
        tax_rate: form.tax_rate ? Number(form.tax_rate) : null,
        weight_grams: form.weight_grams ? Number(form.weight_grams) : null,
        meta_title: form.meta_title || null,
        meta_description: form.meta_description || null,
        slug: form.slug || null,
        og_image: form.og_image || null,
      };

      let savedProduct: any;
      if (product) {
        savedProduct = await api.products.update(String(product.id), productPayload);
      } else {
        savedProduct = await api.products.create(productPayload);
      }

      const productId = String(savedProduct.id);
      for (const v of variants) {
        if (!v.sku?.trim()) continue;
        const vData: any = {
          sku: v.sku,
          name: v.name,
          price: v.price ? Math.round(Number(v.price) * 100) : 0,
          compare_at_price: v.compare_price ? Math.round(Number(v.compare_price) * 100) : null,
          cost_price: v.cost_price ? Math.round(Number(v.cost_price) * 100) : null,
          weight_grams: v.weight_grams || null,
          barcode: v.barcode || null,
          stock_quantity: v.stock_quantity || 0,
          is_active: v.is_active !== false,
          product: savedProduct.id,
        };
        if (v.id) {
          await api.products.updateVariant(productId, String(v.id), vData).catch(() => {});
        } else {
          await api.products.createVariant(productId, vData).catch(() => {});
        }
      }

      success(product ? 'Product updated' : 'Product created');
      onSaved();
      onClose();
    } catch {
      toastError('Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const tabs = [
    { id: 'basic', label: 'Basic Info' },
    { id: 'variants', label: `Variants (${variants.length})` },
    { id: 'seo', label: 'SEO' },
    ...(product ? [{ id: 'images', label: `Images (${productImages.length})` }] : []),
  ];

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,10,30,0.28)', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)', zIndex: 9000, display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end' }}>
      <div role="dialog" aria-modal={true} style={{ width: '600px', height: '100vh', background: 'var(--bg)', overflowY: 'auto', boxShadow: '-4px 0 32px rgba(0,0,0,0.12)', animation: 'slide-in-right 0.25s ease-out', display: 'flex', flexDirection: 'column' }}>
        {/* Header */}
        <div style={{ padding: '18px 24px', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <h2 style={{ fontSize: '16px', fontWeight: 700 }}>{product ? 'Edit Product' : 'Add Product'}</h2>
          <button onClick={onClose} style={{ background: 'var(--cream2)', border: '1px solid var(--cream3)', borderRadius: '8px', padding: '6px 10px', cursor: 'pointer', fontSize: '16px', lineHeight: 1 }}>×</button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid rgba(0,0,0,0.07)', background: 'var(--cream)' }}>
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              style={{
                padding: '12px 20px',
                fontSize: '13px',
                fontWeight: 600,
                border: 'none',
                background: activeTab === tab.id ? '#fff' : 'transparent',
                color: activeTab === tab.id ? 'var(--purple)' : 'var(--text-secondary)',
                borderBottom: activeTab === tab.id ? '2px solid var(--purple)' : '2px solid transparent',
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px' }}>
          {activeTab === 'basic' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Name */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Product Name *</label>
                <input value={form.name} onChange={e => setField('name', e.target.value)} style={inp} placeholder="e.g. Nike Air Zoom Pegasus" />
              </div>

              {/* Brand + HSN */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Brand</label>
                  <input value={form.brand} onChange={e => setField('brand', e.target.value)} style={inp} placeholder="Nike" />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>HSN Code</label>
                  <input value={form.hsn_code} onChange={e => setField('hsn_code', e.target.value)} style={{ ...inp, fontFamily: 'var(--mono)' }} placeholder="61099090" />
                </div>
              </div>

              {/* Category */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Category</label>
                <select value={form.category} onChange={e => setField('category', e.target.value)} style={{ ...inp, background: 'var(--bg)' }}>
                  <option value="">— No category —</option>
                  {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>

              {/* Tax Rate + Weight */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Tax Rate (%)</label>
                  <input type="number" min="0" max="100" step="0.01" value={form.tax_rate} onChange={e => setField('tax_rate', e.target.value)} style={inp} placeholder="18" />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Weight (grams)</label>
                  <input type="number" min="0" value={form.weight_grams} onChange={e => setField('weight_grams', e.target.value)} style={inp} placeholder="500" />
                </div>
              </div>

              {/* Description */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Description</label>
                <textarea value={form.description} onChange={e => setField('description', e.target.value)} rows={4} style={{ ...inp, resize: 'vertical' }} placeholder="Product description..." />
              </div>

              {/* Status */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Status</label>
                <select value={form.status} onChange={e => setField('status', e.target.value)} style={{ ...inp, background: 'var(--bg)' }}>
                  {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>
          )}

          {activeTab === 'variants' && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>Product Variants</label>
                <button type="button" onClick={addVariant} style={{ padding: '6px 12px', background: 'var(--purple)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Plus size={14} /> Add Variant
                </button>
              </div>

              {/* Attribute / Combination Generator */}
              <div style={{ marginBottom: '16px', border: '1px solid var(--card-border)', borderRadius: '8px', overflow: 'hidden' }}>
                <button
                  type="button"
                  onClick={() => setAttrOpen(o => !o)}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: 'var(--cream)', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}
                >
                  <span>Generate Combinations (Color, Size, Material…)</span>
                  {attrOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                {attrOpen && (
                  <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {attributes.map((attr, i) => (
                      <div key={i} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 28px', gap: '8px', alignItems: 'center' }}>
                        <select
                          value={attr.type}
                          onChange={e => setAttrField(i, 'type', e.target.value)}
                          style={{ ...inp, padding: '6px 8px', fontSize: '12px', background: 'var(--bg)' }}
                        >
                          {['Color', 'Size', 'Material', 'Style', 'Finish'].map(t => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                        <input
                          value={attr.values}
                          onChange={e => setAttrField(i, 'values', e.target.value)}
                          placeholder="e.g. Red, Blue, Green (comma-separated)"
                          style={{ ...inp, padding: '6px 8px', fontSize: '12px' }}
                        />
                        <button
                          type="button"
                          onClick={() => removeAttribute(i)}
                          disabled={attributes.length === 1}
                          style={{ background: 'none', border: 'none', cursor: attributes.length === 1 ? 'not-allowed' : 'pointer', color: 'var(--red)', opacity: attributes.length === 1 ? 0.3 : 1, padding: '4px' }}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button type="button" onClick={addAttribute} style={{ padding: '6px 12px', background: 'var(--cream2)', border: '1px solid var(--card-border)', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Plus size={12} /> Add Attribute
                      </button>
                      <button type="button" onClick={generateCombinations} style={{ padding: '6px 14px', background: 'var(--purple)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <RefreshCw size={12} /> Generate Combinations
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Variants table */}
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ background: 'var(--cream2)' }}>
                      {['SKU *', 'Name', 'Price (₹)', 'Compare ₹', 'Cost ₹', 'Stock', 'Weight (g)', 'Barcode', 'Active', 'Images', ''].map(h => (
                        <th key={h} style={{ padding: '8px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', whiteSpace: 'nowrap', fontSize: '11px' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {variants.map((v, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                        <td style={{ padding: '6px 4px' }}>
                          <input value={v.sku} onChange={e => setVariantField(idx, 'sku', e.target.value)} style={{ ...inp, fontFamily: 'var(--mono)', fontSize: '12px', padding: '6px 8px' }} placeholder="SKU-001" />
                        </td>
                        <td style={{ padding: '6px 4px' }}>
                          <input value={v.name} onChange={e => setVariantField(idx, 'name', e.target.value)} style={{ ...inp, fontSize: '12px', padding: '6px 8px' }} placeholder="Size M" />
                        </td>
                        <td style={{ padding: '6px 4px' }}>
                          <input type="number" min="0" step="0.01" value={v.price} onChange={e => setVariantField(idx, 'price', e.target.value)} style={{ ...inp, padding: '6px 8px' }} placeholder="0.00" />
                        </td>
                        <td style={{ padding: '6px 4px' }}>
                          <input type="number" min="0" step="0.01" value={v.compare_price} onChange={e => setVariantField(idx, 'compare_price', e.target.value)} style={{ ...inp, padding: '6px 8px' }} placeholder="0.00" />
                        </td>
                        <td style={{ padding: '6px 4px' }}>
                          <input type="number" min="0" step="0.01" value={v.cost_price} onChange={e => setVariantField(idx, 'cost_price', e.target.value)} style={{ ...inp, padding: '6px 8px' }} placeholder="0.00" />
                        </td>
                        <td style={{ padding: '6px 4px' }}>
                          <input type="number" min="0" value={v.stock_quantity} onChange={e => setVariantField(idx, 'stock_quantity', e.target.value)} style={{ ...inp, padding: '6px 8px', width: '70px' }} placeholder="0" />
                        </td>
                        <td style={{ padding: '6px 4px' }}>
                          <input type="number" min="0" value={v.weight_grams} onChange={e => setVariantField(idx, 'weight_grams', e.target.value)} style={{ ...inp, padding: '6px 8px', width: '80px' }} placeholder="500" />
                        </td>
                        <td style={{ padding: '6px 4px' }}>
                          <input value={v.barcode || ''} onChange={e => setVariantField(idx, 'barcode', e.target.value)} style={{ ...inp, fontFamily: 'var(--mono)', fontSize: '12px', padding: '6px 8px' }} placeholder="1234567890" />
                        </td>
                        <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={v.is_active !== false}
                            onChange={e => setVariantField(idx, 'is_active', e.target.checked)}
                            title="Active"
                          />
                        </td>
                        <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            {v.images?.length > 0 && (
                              <span style={{ fontSize: '10px', color: 'var(--green)' }}>{v.images.length} img</span>
                            )}
                            <VariantImageUpload
                              variant={v}
                              onImageUploaded={(url) => handleVariantImageUpload(idx, url)}
                            />
                          </div>
                        </td>
                        <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                          {variants.length > 1 && (
                            <button type="button" onClick={() => removeVariant(idx)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', fontSize: '16px', lineHeight: 1, padding: '2px 6px' }}>
                              <Trash2 size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'seo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600 }}>Meta Title</label>
                  <span style={{ fontSize: '11px', color: form.meta_title.length > 60 ? 'var(--red)' : 'var(--text-muted)' }}>
                    {form.meta_title.length}/70
                  </span>
                </div>
                <input
                  value={form.meta_title}
                  onChange={e => setField('meta_title', e.target.value)}
                  maxLength={70}
                  style={inp}
                  placeholder="Page title for search engines"
                />
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600 }}>Meta Description</label>
                  <span style={{ fontSize: '11px', color: form.meta_description.length > 140 ? 'var(--red)' : 'var(--text-muted)' }}>
                    {form.meta_description.length}/160
                  </span>
                </div>
                <textarea
                  value={form.meta_description}
                  onChange={e => setField('meta_description', e.target.value)}
                  maxLength={160}
                  rows={3}
                  style={{ ...inp, resize: 'vertical' }}
                  placeholder="Brief description for search results"
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>URL Slug</label>
                <input
                  value={form.slug}
                  onChange={e => {
                    slugAutoRef.current = false;
                    setField('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
                  }}
                  style={{ ...inp, fontFamily: 'var(--mono)' }}
                  placeholder="auto-generated-from-name"
                />
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Auto-generated from product name. Edit to override.
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>OG Image URL</label>
                <input
                  value={form.og_image}
                  onChange={e => setField('og_image', e.target.value)}
                  style={inp}
                  placeholder="https://example.com/og-image.jpg"
                />
              </div>
            </div>
          )}

          {activeTab === 'images' && product && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>Product Images</label>
                <label style={{ padding: '6px 12px', background: 'var(--purple)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Upload size={14} /> Upload
                  <input type="file" accept="image/*" onChange={handleProductImageUpload} style={{ display: 'none' }} />
                </label>
              </div>

              {imagesLoading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}>
                  <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
                </div>
              ) : productImages.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                  <p>No images uploaded yet</p>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                  {productImages.map((img) => (
                    <div key={img.id} style={{ position: 'relative', borderRadius: '8px', overflow: 'hidden', border: img.is_primary ? '2px solid var(--purple)' : '1px solid var(--card-border)' }}>
                      <img src={img.image_url || img.url} alt="" style={{ width: '100%', height: '120px', objectFit: 'cover' }} />
                      {img.is_primary && (
                        <span style={{ position: 'absolute', top: '4px', left: '4px', background: 'var(--purple)', color: '#fff', fontSize: '9px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px' }}>
                          PRIMARY
                        </span>
                      )}
                      <div style={{ position: 'absolute', top: '4px', right: '4px', display: 'flex', gap: '4px' }}>
                        {!img.is_primary && (
                          <button 
                            onClick={() => handleSetPrimaryImage(img.id)}
                            style={{ background: 'rgba(0,0,0,0.6)', border: 'none', borderRadius: '4px', padding: '4px', cursor: 'pointer', color: '#fff' }}
                            title="Set as primary"
                          >
                            <Upload size={12} />
                          </button>
                        )}
                        <button 
                          onClick={() => handleDeleteImage(img.id)}
                          style={{ background: 'rgba(239,68,68,0.8)', border: 'none', borderRadius: '4px', padding: '4px', cursor: 'pointer', color: '#fff' }}
                          title="Delete"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', borderTop: '1px solid rgba(0,0,0,0.07)', flexShrink: 0, display: 'flex', gap: '10px' }}>
          <button
            onClick={handleSubmit}
            disabled={saving}
            style={{ flex: 1, padding: '11px', background: 'var(--purple)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, fontSize: '14px', cursor: saving ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {saving ? 'Saving…' : product ? 'Update Product' : 'Create Product'}
          </button>
          <button
            onClick={onClose}
            style={{ padding: '11px 20px', background: 'var(--bg)', border: '1px solid var(--cream3)', borderRadius: '8px', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
