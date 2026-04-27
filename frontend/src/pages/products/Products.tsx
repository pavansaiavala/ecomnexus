import { useState, useEffect, useCallback } from 'react';
import { Loader2, Search, Plus, Trash2, Upload, Image as ImageIcon, X, AlertCircle, Package, Tag, ChevronRight, Pencil, Check } from 'lucide-react';
import { CanDo } from '../../components/auth/CanDo';
import api from '../../services/api';
import type { Product } from '../../types';
import ProductFormModal from './ProductFormModal';
import ProductImporter from './ProductImporter';
import { useToast } from '../../contexts/ToastContext';

const fmt = (n: number) => `₹${((n || 0) / 100).toLocaleString('en-IN')}`;

const STATUS_TABS = [
  { value: 'all',       label: 'All' },
  { value: 'active',    label: 'Active' },
  { value: 'inactive',  label: 'Inactive' },
  { value: 'low_stock', label: 'Low Stock' },
];

// ─── Categories Tab ───────────────────────────────────────────────────────────
function CategoriesTab() {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState('');
  const [newParent, setNewParent] = useState('');
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const { success, error: toastError } = useToast();

  const fetchCategories = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await api.products.listCategories();
      setCategories(res.results || res || []);
    } catch {
      toastError('Failed to load categories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchCategories(); }, [fetchCategories]);

  const flatList = (cats: any[], depth = 0): { cat: any; depth: number }[] => {
    const out: { cat: any; depth: number }[] = [];
    for (const c of cats) {
      out.push({ cat: c, depth });
      if (c.children?.length) out.push(...flatList(c.children, depth + 1));
    }
    return out;
  };

  // Build flat list from all categories (treat parent=null as roots)
  const allFlat = flatList(
    categories.filter((c: any) => !c.parent),
  );
  // Also include categories that have a parent but whose parent wasn't returned nested
  const listedIds = new Set(allFlat.map(x => x.cat.id));
  const orphans = categories.filter((c: any) => c.parent && !listedIds.has(c.id));
  orphans.forEach(c => allFlat.push({ cat: c, depth: 1 }));

  const handleAdd = async () => {
    if (!newName.trim()) return;
    setAdding(true);
    try {
      await api.products.createCategory({ name: newName.trim(), parent: newParent || null });
      success('Category created');
      setNewName('');
      setNewParent('');
      fetchCategories();
    } catch {
      toastError('Failed to create category');
    } finally {
      setAdding(false);
    }
  };

  const handleEditSave = async (id: string) => {
    if (!editName.trim()) return;
    try {
      await api.products.updateCategory(id, { name: editName.trim() });
      success('Category updated');
      setEditId(null);
      fetchCategories();
    } catch {
      toastError('Failed to update category');
    }
  };

  const handleDelete = (id: string, name: string) => {
    setConfirmState({
      title: 'Delete Category',
      message: `Delete category "${name}"? This cannot be undone.`,
      onConfirm: async () => {
        setConfirmState(null);
        setDeletingId(id);
        try {
          await api.products.deleteCategory(id);
          success('Category deleted');
          fetchCategories();
        } catch {
          toastError('Failed to delete category');
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  const inp = {
    padding: '8px 12px',
    borderRadius: '7px',
    border: '1px solid var(--card-border)',
    fontSize: '13px',
    fontFamily: 'var(--font)',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Add Category form */}
      <div className="nx-table-card" style={{ padding: '16px' }}>
        <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '12px' }}>Add Category</div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder="Category name"
            style={{ ...inp, flex: '1 1 180px' }}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
          />
          <select
            value={newParent}
            onChange={e => setNewParent(e.target.value)}
            style={{ ...inp, flex: '1 1 180px', background: 'var(--bg)' }}
          >
            <option value="">— No parent (top level) —</option>
            {categories.map((c: any) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <button
            onClick={handleAdd}
            disabled={adding || !newName.trim()}
            className="nx-btn nx-btn-primary"
            style={{ opacity: adding || !newName.trim() ? 0.6 : 1, whiteSpace: 'nowrap' }}
          >
            {adding ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
            Add
          </button>
        </div>
      </div>

      {/* Category tree */}
      <div className="nx-table-card">
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}>
            <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
          </div>
        ) : allFlat.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
            <Tag size={28} style={{ marginBottom: 8 }} />
            <div style={{ fontWeight: 600 }}>No categories yet</div>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Parent</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {allFlat.map(({ cat, depth }) => (
                <tr key={cat.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingLeft: depth * 20 }}>
                      {depth > 0 && <ChevronRight size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />}
                      {editId === String(cat.id) ? (
                        <input
                          value={editName}
                          onChange={e => setEditName(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') handleEditSave(String(cat.id)); if (e.key === 'Escape') setEditId(null); }}
                          autoFocus
                          style={{ ...inp, padding: '4px 8px', fontSize: '13px' }}
                        />
                      ) : (
                        <span style={{ fontWeight: depth === 0 ? 600 : 400 }}>{cat.name}</span>
                      )}
                    </div>
                  </td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
                    {cat.parent_name || (cat.parent ? `#${cat.parent}` : '—')}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                      {editId === String(cat.id) ? (
                        <>
                          <button onClick={() => handleEditSave(String(cat.id))} className="nx-btn" style={{ padding: '4px 10px', fontSize: '12px' }}>
                            <Check size={12} /> Save
                          </button>
                          <button onClick={() => setEditId(null)} className="nx-btn" style={{ padding: '4px 10px', fontSize: '12px' }}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => { setEditId(String(cat.id)); setEditName(cat.name); }}
                            className="icon-btn"
                            title="Edit name"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => handleDelete(String(cat.id), cat.name)}
                            disabled={deletingId === String(cat.id)}
                            className="icon-btn"
                            style={{ color: 'var(--red-dark)', borderColor: 'var(--red-light)' }}
                            title="Delete"
                          >
                            {deletingId === String(cat.id) ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {confirmState && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 1000 }}>
          <div role="dialog" aria-modal={true} style={{ background: 'var(--bg)', borderRadius: '16px', width: '100%', maxWidth: '360px', textAlign: 'center', padding: '24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>{confirmState.title}</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px' }}>{confirmState.message}</p>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button onClick={() => setConfirmState(null)} style={{ flex: 1, padding: '9px 16px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>Cancel</button>
              <button onClick={confirmState.onConfirm} style={{ flex: 1, padding: '9px 16px', borderRadius: '8px', border: 'none', background: 'var(--red)', color: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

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
      <div style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: 24, width: 400, boxShadow: 'var(--shadow-lg)' }}>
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
      <div style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: 24, width: 360, boxShadow: 'var(--shadow-lg)' }}>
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
  const [pageTab, setPageTab] = useState<'products' | 'categories' | 'import'>('products');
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
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);
  const { success, error: toastError } = useToast();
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

  const handleBulkPrice = async () => {
    if (!bulkPrice || isNaN(Number(bulkPrice))) { toastError('Enter a valid price'); return; }
    setBulkLoading(true);
    try {
      await api.products.bulkPriceUpdate({
        product_ids: Array.from(selectedIds).map(String),
        price_paise: Math.round(Number(bulkPrice) * 100),
      });
      success(`Price updated for ${selectedIds.size} product(s)`);
      setSelectedIds(new Set());
      setBulkPrice('');
      fetchProducts();
    } catch {
      toastError('Bulk price update failed');
    } finally {
      setBulkLoading(false);
    }
  };

  const handleBulkStatus = async (is_active: boolean) => {
    setBulkLoading(true);
    try {
      await api.products.bulkStatus({
        product_ids: Array.from(selectedIds).map(String),
        is_active,
      });
      success(`${selectedIds.size} product(s) ${is_active ? 'activated' : 'deactivated'}`);
      setSelectedIds(new Set());
      fetchProducts();
    } catch {
      toastError('Bulk status update failed');
    } finally {
      setBulkLoading(false);
    }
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
          {pageTab === 'products' && (
            <button onClick={() => { setEditProduct(null); setFormOpen(true); }} className="nx-btn nx-btn-primary">
              <Plus size={14} /> Add Product
            </button>
          )}
        </div>
      </div>

      {/* Page-level tabs: Products | Categories | Import */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--card-border)', gap: 0 }}>
        {([['products', 'Products'], ['categories', 'Categories'], ['import', 'Import']] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setPageTab(id)}
            style={{
              padding: '10px 20px',
              fontSize: '13px',
              fontWeight: 600,
              border: 'none',
              background: 'transparent',
              color: pageTab === id ? 'var(--purple)' : 'var(--text-secondary)',
              borderBottom: pageTab === id ? '2px solid var(--purple)' : '2px solid transparent',
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Categories tab */}
      {pageTab === 'categories' && <CategoriesTab />}

      {/* Import tab */}
      {pageTab === 'import' && <ProductImporter />}

      {/* Products tab content */}
      {pageTab === 'products' && <>

      {error && (
        <div className="nx-error-banner">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button onClick={fetchProducts} className="nx-pagination-btn" style={{ marginLeft: 'auto' }}>Retry</button>
        </div>
      )}

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: 'var(--orange-light, #fff7ed)', border: '1px solid var(--purple)', borderRadius: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--purple)' }}>
            {selectedIds.size} selected
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="number"
              min="0"
              step="0.01"
              value={bulkPrice}
              onChange={e => setBulkPrice(e.target.value)}
              placeholder="Price ₹"
              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--card-border)', fontSize: 13, width: 110 }}
            />
            <button
              onClick={handleBulkPrice}
              disabled={bulkLoading || !bulkPrice}
              className="nx-btn nx-btn-primary"
              style={{ padding: '6px 12px', fontSize: 12, opacity: bulkLoading || !bulkPrice ? 0.6 : 1 }}
            >
              {bulkLoading ? <Loader2 size={12} className="animate-spin" /> : null} Apply Price
            </button>
          </div>
          <button
            onClick={() => handleBulkStatus(true)}
            disabled={bulkLoading}
            className="nx-btn"
            style={{ padding: '6px 12px', fontSize: 12 }}
          >
            Activate All
          </button>
          <button
            onClick={() => handleBulkStatus(false)}
            disabled={bulkLoading}
            className="nx-btn"
            style={{ padding: '6px 12px', fontSize: 12 }}
          >
            Deactivate All
          </button>
          <button
            onClick={() => setSelectedIds(new Set())}
            className="nx-btn"
            style={{ padding: '6px 12px', fontSize: 12, marginLeft: 'auto' }}
          >
            <X size={12} /> Clear Selection
          </button>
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
                    <CanDo module="products" action="delete">
                      <button onClick={() => setDeleteProduct(p)} className="icon-btn"
                        style={{ color: 'var(--red-dark)', borderColor: 'var(--red-light)' }} title="Delete">
                        <Trash2 size={14} />
                      </button>
                    </CanDo>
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
      </>}
    </div>
  );
}
