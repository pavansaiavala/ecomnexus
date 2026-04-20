import { useState, useEffect, useCallback } from 'react';
import { Loader2, Search, Plus, Trash2, Upload, Image as ImageIcon, X, AlertCircle, Package } from 'lucide-react';
import api from '../../services/api';
import type { Product } from '../../types';
import ProductFormModal from './ProductFormModal';
import { useToast } from '../../contexts/ToastContext';

const fmt = (n: number) => `₹${((n || 0) / 100).toLocaleString('en-IN')}`;

const STATUS_TABS = [
  { value: 'all',       label: 'All' },
  { value: 'active',    label: 'Active' },
  { value: 'inactive',  label: 'Inactive' },
  { value: 'low_stock', label: 'Low Stock' },
];

// ─── Image Upload Modal ───────────────────────────────────────────────────────
function ImageUploadModal({ product, onClose, onSaved }: { product: Product; onClose: () => void; onSaved: () => void }) {
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const { success, error: toastError } = useToast();

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toastError('Please select an image file'); return; }
    if (file.size > 5 * 1024 * 1024) { toastError('Image must be less than 5MB'); return; }
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => setPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    try {
      await api.products.uploadImage(String(product.id), selectedFile);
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
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: 24, width: 400, boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>Upload Product Image</h3>
          <button onClick={onClose} className="icon-btn"><X size={14} /></button>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>{product.name}</p>
        {!preview ? (
          <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            padding: '40px 20px', border: '2px dashed var(--border)', borderRadius: 10,
            cursor: 'pointer', background: 'var(--bg-secondary)' }}>
            <ImageIcon size={32} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Click to select image</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Max 5MB (JPG, PNG, WebP)</span>
            <input type="file" accept="image/*" onChange={handleFileSelect} style={{ display: 'none' }} />
          </label>
        ) : (
          <div style={{ position: 'relative' }}>
            <img src={preview} alt="Preview" style={{ width: '100%', height: 200, objectFit: 'cover', borderRadius: 10 }} />
            <button onClick={() => { setPreview(null); setSelectedFile(null); }}
              style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.6)', border: 'none', borderRadius: '50%', padding: 4, cursor: 'pointer', color: '#fff' }}>
              <X size={14} />
            </button>
          </div>
        )}
        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          <button onClick={handleUpload} disabled={!selectedFile || uploading}
            className="nx-btn nx-btn-primary nx-btn-block" style={{ opacity: !selectedFile || uploading ? 0.5 : 1 }}>
            {uploading && <Loader2 size={14} className="animate-spin" />}
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
          <button onClick={onClose} className="nx-btn nx-btn-block">Cancel</button>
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
      await api.products.delete(String(product.id));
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
      <div style={{ background: '#fff', borderRadius: 'var(--radius)', padding: 24, width: 360, boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--red-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Trash2 size={20} style={{ color: 'var(--red-dark)' }} />
          </div>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>Delete Product?</h3>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 20 }}>
          Are you sure you want to delete <strong>{product.name}</strong>? This action cannot be undone.
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={handleDelete} disabled={deleting}
            className="nx-btn nx-btn-block"
            style={{ background: 'var(--red)', color: '#fff', borderColor: 'var(--red)', opacity: deleting ? 0.6 : 1 }}>
            {deleting && <Loader2 size={14} className="animate-spin" />}
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
          <button onClick={onClose} className="nx-btn nx-btn-block">Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Products Page ────────────────────────────────────────────────────────
export default function Products() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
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
    setError(null);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (debouncedQuery) params.search = debouncedQuery;
      if (statusFilter === 'active') params.is_active = true;
      if (statusFilter === 'inactive') params.is_active = false;
      if (statusFilter === 'low_stock') params.low_stock = true;
      const res: any = await api.products.list(params);
      setProducts(res.results || []);
      setTotalCount(res.count || 0);
    } catch (err: any) {
      setError(err?.message || 'Failed to load products.');
    } finally { setLoading(false); }
  }, [page, debouncedQuery, statusFilter]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);
  useEffect(() => { setPage(1); }, [debouncedQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const toggleSelect = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelectedIds(next);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === products.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(products.map(p => p.id)));
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Page head */}
      <div className="nx-page-head">
        <div>
          <div className="nx-page-title">Products</div>
          <div className="nx-page-sub">{totalCount.toLocaleString()} products · live from backend</div>
        </div>
        <div className="nx-page-actions">
          <button onClick={() => { setEditProduct(null); setFormOpen(true); }} className="nx-btn nx-btn-primary">
            <Plus size={14} /> Add Product
          </button>
        </div>
      </div>

      {error && (
        <div className="nx-error-banner">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button onClick={fetchProducts} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>Retry</button>
        </div>
      )}

      {/* Filter pills + search */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div className="filter-pills" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {STATUS_TABS.map(s => (
            <button key={s.value} onClick={() => setStatusFilter(s.value)}
              className={`pill ${statusFilter === s.value ? 'active' : ''}`}>
              {s.label}
            </button>
          ))}
        </div>
        <div style={{ position: 'relative', width: 280 }}>
          <Search size={14} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search products, SKUs…" className="input" />
        </div>
      </div>

      {/* Table */}
      <div className="nx-table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: 40 }}>
                <input type="checkbox" checked={selectedIds.size > 0 && selectedIds.size === products.length} onChange={toggleSelectAll} />
              </th>
              {['Image', 'Product', 'Category', 'Price', 'Variants', 'Status', 'Actions'].map(h => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 6 }).map((_, i) => (
              <tr key={`sk-${i}`}><td colSpan={8} style={{ padding: 0 }}>
                <div className="nx-skeleton" style={{ height: 52, margin: '6px 16px' }} />
              </td></tr>
            ))}
            {!loading && !error && products.length === 0 && (
              <tr><td colSpan={8} className="nx-table-state">
                <Package size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
                <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>No products found</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>Add your first product to get started</div>
              </td></tr>
            )}
            {!loading && products.map(p => (
              <tr key={p.id} style={{ cursor: 'pointer' }}>
                <td onClick={e => toggleSelect(p.id, e)} style={{ width: 40 }}>
                  <input type="checkbox" checked={selectedIds.has(p.id)} onChange={() => { /* handled by click */ }} />
                </td>
                <td style={{ width: 60 }}>
                  {(p as any).featured_image
                    ? <img src={(p as any).featured_image} style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover' }} alt="" />
                    : <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Package size={16} style={{ color: 'var(--text-muted)' }} />
                      </div>}
                </td>
                <td onClick={() => { setEditProduct(p); setFormOpen(true); }}>
                  <div style={{ fontWeight: 700 }}>{p.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--mono)' }}>{(p as any).variants?.[0]?.sku || p.slug || '—'}</div>
                </td>
                <td onClick={() => { setEditProduct(p); setFormOpen(true); }} style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                  {(p.category as any)?.name || '—'}
                </td>
                <td onClick={() => { setEditProduct(p); setFormOpen(true); }} className="amount">
                  {fmt((p as any).variants?.[0]?.price || 0)}
                </td>
                <td onClick={() => { setEditProduct(p); setFormOpen(true); }} style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                  {(p as any).variants?.length || 0}
                </td>
                <td onClick={() => { setEditProduct(p); setFormOpen(true); }}>
                  <span className={`badge ${p.is_active ? 'badge-delivered' : 'badge-cancelled'}`}>
                    <span className="badge-dot" />{p.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td onClick={e => e.stopPropagation()} style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button onClick={() => setUploadProduct(p)} className="icon-btn" title="Upload Image">
                      <Upload size={14} />
                    </button>
                    <button onClick={() => { setEditProduct(p); setFormOpen(true); }} className="nx-btn" style={{ padding: '6px 12px', fontSize: 12 }}>
                      Edit
                    </button>
                    <button onClick={() => setDeleteProduct(p)} className="icon-btn"
                      style={{ color: 'var(--red-dark)', borderColor: 'var(--red-light)' }} title="Delete">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {totalCount > 0 && (
          <div className="nx-pagination">
            <span>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount.toLocaleString()}</span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button className="nx-pagination-btn" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>← Prev</button>
              <span style={{ padding: '0 10px', fontSize: 12 }}>{page} / {totalPages}</span>
              <button className="nx-pagination-btn" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>Next →</button>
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
