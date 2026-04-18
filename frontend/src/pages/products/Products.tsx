import { useState, useEffect, useCallback } from 'react';
import { Loader2, Search, Plus, Trash2, Upload, Image as ImageIcon, X } from 'lucide-react';
import api from '../../services/api';
import type { Product } from '../../types';
import ProductFormModal from './ProductFormModal';
import { useToast } from '../../contexts/ToastContext';

const cardStyle = { background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' };
const th = { padding: '10px 16px', textAlign: 'left' as const, fontSize: '11px', fontWeight: 600, textTransform: 'uppercase' as const, color: 'var(--text-muted)', background: 'var(--cream2)' };
const td = { padding: '11px 16px', fontSize: '13px', borderBottom: '1px solid rgba(0,0,0,0.04)', verticalAlign: 'middle' as const };
const fmt = (n: number) => `₹${((n || 0) / 100).toLocaleString('en-IN')}`;

// ─── Image Upload Modal ───────────────────────────────────────────────────────
function ImageUploadModal({ product, onClose, onSaved }: { product: Product; onClose: () => void; onSaved: () => void }) {
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const { success, error: toastError } = useToast();

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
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
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => setPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('image', selectedFile);
      formData.append('product', String(product.id));
      formData.append('is_primary', 'true');
      
      await fetch('/api/product-images/', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('nexus_access_token')}`,
        },
        body: formData,
      });
      success('Image uploaded successfully');
      onSaved();
      onClose();
    } catch {
      toastError('Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: '24px', width: '400px', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Upload Product Image</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: 'var(--text-muted)' }}>×</button>
        </div>
        
        <div style={{ marginBottom: '16px' }}>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' }}>{product.name}</p>
          
          {!preview ? (
            <label style={{ 
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              padding: '40px 20px', border: '2px dashed var(--card-border)', borderRadius: '8px',
              cursor: 'pointer', background: 'var(--cream)'
            }}>
              <ImageIcon size={32} style={{ color: 'var(--text-muted)', marginBottom: '8px' }} />
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Click to select image</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Max 5MB (JPG, PNG, WebP)</span>
              <input type="file" accept="image/*" onChange={handleFileSelect} style={{ display: 'none' }} />
            </label>
          ) : (
            <div style={{ position: 'relative' }}>
              <img src={preview} alt="Preview" style={{ width: '100%', height: '200px', objectFit: 'cover', borderRadius: '8px' }} />
              <button 
                onClick={() => { setPreview(null); setSelectedFile(null); }}
                style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(0,0,0,0.6)', border: 'none', borderRadius: '50%', padding: '4px', cursor: 'pointer', color: '#fff' }}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button 
            onClick={handleUpload} 
            disabled={!selectedFile || uploading}
            style={{ flex: 1, padding: '10px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: !selectedFile || uploading ? 'not-allowed' : 'pointer', opacity: !selectedFile || uploading ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          >
            {uploading && <Loader2 size={14} className="animate-spin" />}
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
          <button onClick={onClose} style={{ padding: '10px 20px', background: '#fff', border: '1px solid var(--cream3)', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Delete Confirmation Modal ────────────────────────────────────────────────
function DeleteModal({ product, onClose, onDeleted }: { product: Product; onClose: () => void; onDeleted: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const { success, error: toastError } = useToast();

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.products.deleteProduct(product.id);
      success('Product deleted successfully');
      onDeleted();
      onClose();
    } catch {
      toastError('Failed to delete product');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: '24px', width: '360px', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Trash2 size={20} style={{ color: 'var(--red)' }} />
          </div>
          <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Delete Product?</h3>
        </div>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '20px' }}>
          Are you sure you want to delete <strong>{product.name}</strong>? This action cannot be undone.
        </p>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button 
            onClick={handleDelete} 
            disabled={deleting}
            style={{ flex: 1, padding: '10px', background: 'var(--red)', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: deleting ? 'not-allowed' : 'pointer', opacity: deleting ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          >
            {deleting && <Loader2 size={14} className="animate-spin" />}
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
          <button onClick={onClose} style={{ padding: '10px 20px', background: '#fff', border: '1px solid var(--cream3)', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Products Page ────────────────────────────────────────────────────────
export default function Products() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [uploadProduct, setUploadProduct] = useState<Product | null>(null);
  const [deleteProduct, setDeleteProduct] = useState<Product | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const pageSize = 24;

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (debouncedQuery) params.search = debouncedQuery;
      const res = await api.products.getProducts(params);
      setProducts(res.results || []);
      setTotalCount(res.count || 0);
    } catch { } finally { setLoading(false); }
  }, [page, debouncedQuery]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);
  useEffect(() => { setPage(1); }, [debouncedQuery]);

  const totalPages = Math.ceil(totalCount / pageSize);

  const toggleSelect = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selectedIds);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelectedIds(next);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === products.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(products.map(p => p.id)));
    }
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{ position: 'relative', flex: 1, maxWidth: '320px' }}>
          <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search products, SKUs..."
            style={{ width: '100%', padding: '9px 12px 9px 34px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px', background: '#fff', boxSizing: 'border-box' }} />
        </div>
        <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginLeft: 'auto' }}>{totalCount.toLocaleString()} products</span>
        <button onClick={() => { setEditProduct(null); setFormOpen(true); }}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px', background: 'var(--orange)', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
          <Plus size={14} /> Add Product
        </button>
      </div>

      {/* Table */}
      <div style={{ ...cardStyle, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ ...th, width: '40px' }}>
                <input type="checkbox" checked={selectedIds.size > 0 && selectedIds.size === products.length} onChange={toggleSelectAll} />
              </th>
              {['IMG', 'Product', 'Category', 'Price', 'Variants', 'Status', 'Actions'].map(h => <th key={h} style={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '60px' }}><Loader2 size={24} className="animate-spin" style={{ color: 'var(--orange)' }} /></td></tr>}
            {!loading && products.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>No products found</td></tr>}
            {!loading && products.map(p => (
              <tr key={p.id} 
                style={{ cursor: 'pointer', borderBottom: '1px solid rgba(0,0,0,0.04)' }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(0,0,0,0.015)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                <td style={{ padding: '10px 8px 10px 16px' }} onClick={e => toggleSelect(p.id, e)}>
                  <input type="checkbox" checked={selectedIds.has(p.id)} onChange={() => {}} />
                </td>
                <td style={{ padding: '10px 8px', width: '52px' }}>
                  {(p as any).featured_image
                    ? <img src={(p as any).featured_image} style={{ width: '36px', height: '36px', borderRadius: '6px', objectFit: 'cover' }} alt="" />
                    : <div style={{ width: '36px', height: '36px', borderRadius: '6px', background: 'var(--cream2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px' }}>📦</div>}
                </td>
                <td style={td} onClick={() => { setEditProduct(p); setFormOpen(true); }}>
                  <div style={{ fontWeight: 700 }}>{p.name}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>{(p as any).variants?.[0]?.sku || p.slug || '—'}</div>
                </td>
                <td style={{ ...td, color: 'var(--text-secondary)', fontSize: '12px' }} onClick={() => { setEditProduct(p); setFormOpen(true); }}>{(p.category as any)?.name || '—'}</td>
                <td style={{ ...td, fontWeight: 700 }} onClick={() => { setEditProduct(p); setFormOpen(true); }}>{fmt((p as any).variants?.[0]?.price || 0)}</td>
                <td style={{ ...td, color: 'var(--text-secondary)', fontSize: '12px' }} onClick={() => { setEditProduct(p); setFormOpen(true); }}>{(p as any).variants?.length || 0}</td>
                <td style={td} onClick={() => { setEditProduct(p); setFormOpen(true); }}>
                  <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 9px', borderRadius: '20px', background: p.is_active ? 'rgba(34,197,94,0.1)' : 'rgba(0,0,0,0.06)', color: p.is_active ? 'var(--green)' : 'var(--text-muted)' }}>
                    {p.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td style={{ ...td, textAlign: 'right' }} onClick={e => e.stopPropagation()}>
                  <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                    <button 
                      onClick={() => setUploadProduct(p)} 
                      style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid var(--cream3)', background: '#fff', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      title="Upload Image"
                    >
                      <Upload size={12} />
                    </button>
                    <button 
                      onClick={() => { setEditProduct(p); setFormOpen(true); }} 
                      style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid var(--cream3)', background: '#fff', fontSize: '12px', cursor: 'pointer' }}
                    >
                      Edit
                    </button>
                    <button 
                      onClick={() => setDeleteProduct(p)} 
                      style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.05)', fontSize: '12px', cursor: 'pointer', color: 'var(--red)' }}
                      title="Delete"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {totalCount > pageSize && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 20px', borderTop: '1px solid rgba(0,0,0,0.05)' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{(page-1)*pageSize+1}–{Math.min(page*pageSize, totalCount)} of {totalCount}</span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button onClick={() => setPage(p => p-1)} disabled={page===1} style={{ padding: '5px 12px', borderRadius: '6px', border: '1px solid var(--cream3)', background: '#fff', fontSize: '12px', cursor: page===1?'not-allowed':'pointer', opacity: page===1?0.4:1 }}>← Prev</button>
              <button onClick={() => setPage(p => p+1)} disabled={page>=totalPages} style={{ padding: '5px 12px', borderRadius: '6px', border: '1px solid var(--cream3)', background: '#fff', fontSize: '12px', cursor: page>=totalPages?'not-allowed':'pointer', opacity: page>=totalPages?0.4:1 }}>Next →</button>
            </div>
          </div>
        )}
      </div>

      {formOpen && <ProductFormModal product={editProduct} onClose={() => setFormOpen(false)} onSaved={() => { setFormOpen(false); fetchProducts(); }} />}
      {uploadProduct && <ImageUploadModal product={uploadProduct} onClose={() => setUploadProduct(null)} onSaved={() => { fetchProducts(); }} />}
      {deleteProduct && <DeleteModal product={deleteProduct} onClose={() => setDeleteProduct(null)} onDeleted={() => { fetchProducts(); setDeleteProduct(null); }} />}
    </div>
  );
}
