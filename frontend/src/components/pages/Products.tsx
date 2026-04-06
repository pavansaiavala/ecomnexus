import { useState, useEffect, useCallback } from 'react';
import { Plus, Search, Edit2, Trash2, Package } from 'lucide-react';
import api from '../../services/api';
import type { Product, ProductCategory } from '../../types';
import { formatCurrency, formatDate } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Modal from '../ui/Modal';
import { useToast } from '../../contexts/ToastContext';

const emptyForm = { name: '', description: '', brand: '', hsn_code: '', tax_rate: 0, category_id: '', is_active: true };

export default function Products() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const pageSize = 20;

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      if (categoryFilter) params.category = categoryFilter;
      const res = await api.products.getProducts(params);
      setProducts(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter, toast]);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await api.categories.getCategories({ page_size: 100 });
      setCategories(res.results);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);
  useEffect(() => { fetchCategories(); }, [fetchCategories]);

  const openCreate = () => {
    setEditingProduct(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditingProduct(p);
    setForm({
      name: p.name,
      description: p.description,
      brand: p.brand,
      hsn_code: p.hsn_code,
      tax_rate: p.tax_rate,
      category_id: p.category?.id?.toString() ?? '',
      is_active: p.is_active,
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        description: form.description,
        brand: form.brand,
        hsn_code: form.hsn_code,
        tax_rate: form.tax_rate,
        is_active: form.is_active,
      };
      if (form.category_id) payload.category = Number(form.category_id);
      if (editingProduct) {
        await api.products.updateProduct(editingProduct.id, payload);
        toast.success('Product updated');
      } else {
        await api.products.createProduct(payload as Partial<Product>);
        toast.success('Product created');
      }
      setModalOpen(false);
      fetchProducts();
    } catch {
      toast.error('Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    const ok = await toast.confirm(`Delete "${p.name}"? This cannot be undone.`);
    if (!ok) return;
    try {
      await api.products.deleteProduct(p.id);
      toast.success('Product deleted');
      fetchProducts();
    } catch {
      toast.error('Failed to delete product');
    }
  };

  const columns: Column<Product>[] = [
    {
      key: 'name',
      label: 'Product',
      sortable: true,
      render: (r) => (
        <div className="flex items-center gap-3">
          {r.featured_image ? (
            <img src={r.featured_image} alt={r.name} className="h-10 w-10 rounded-lg object-cover" />
          ) : (
            <div className="h-10 w-10 rounded-lg bg-slate-100 flex items-center justify-center">
              <Package className="h-5 w-5 text-slate-400" />
            </div>
          )}
          <div>
            <p className="font-medium text-slate-800">{r.name}</p>
            <p className="text-xs text-slate-400">{r.brand}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'variants',
      label: 'SKUs',
      render: (r) => (
        <div className="space-y-0.5">
          {r.variants.slice(0, 2).map((v) => (
            <p key={v.id} className="text-xs text-slate-600">{v.sku}</p>
          ))}
          {r.variants.length > 2 && <p className="text-xs text-slate-400">+{r.variants.length - 2} more</p>}
        </div>
      ),
    },
    { key: 'category', label: 'Category', render: (r) => r.category?.name ?? '-' },
    { key: 'is_active', label: 'Status', render: (r) => <Badge variant={r.is_active ? 'success' : 'warning'}>{r.is_active ? 'Active' : 'Inactive'}</Badge> },
    {
      key: 'price',
      label: 'Price',
      render: (r) => r.variants.length > 0 ? formatCurrency(r.variants[0].price) : '-',
    },
    {
      key: 'stock',
      label: 'Stock',
      render: (r) => {
        const total = r.variants.reduce((s, v) => s + v.stock_quantity, 0);
        const low = r.variants.some((v) => v.stock_quantity <= v.low_stock_threshold);
        return <span className={low ? 'text-red-600 font-medium' : ''}>{total}{low ? ' (Low)' : ''}</span>;
      },
    },
    { key: 'created_at', label: 'Created', render: (r) => formatDate(r.created_at) },
    {
      key: 'actions',
      label: '',
      render: (r) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" icon={<Edit2 className="h-4 w-4" />} onClick={(e) => { e.stopPropagation(); openEdit(r); }} />
          <Button variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4 text-red-500" />} onClick={(e) => { e.stopPropagation(); handleDelete(r); }} />
        </div>
      ),
    },
  ];

  const categoryOptions = [
    { value: '', label: 'All Categories' },
    ...categories.map((c) => ({ value: String(c.id), label: c.name })),
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Products</h2>
          <p className="text-sm text-slate-500">{totalCount} products</p>
        </div>
        <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>Add Product</Button>
      </div>

      <div className="card p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <Input
            placeholder="Search products..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            icon={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="w-48">
          <Select options={categoryOptions} value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }} />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={products}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onRowClick={openEdit}
        loading={loading}
        keyExtractor={(r) => r.id}
        emptyMessage="No products found"
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingProduct ? 'Edit Product' : 'Create Product'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={handleSave}>{editingProduct ? 'Update' : 'Create'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input label="Product Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Enter product name" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
            <Select label="Category" options={categoryOptions.slice(1)} value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} placeholder="Select category" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="HSN Code" value={form.hsn_code} onChange={(e) => setForm({ ...form, hsn_code: e.target.value })} />
            <Input label="Tax Rate (%)" type="number" value={String(form.tax_rate)} onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Description</label>
            <textarea
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="rounded border-slate-300" />
            Active
          </label>

          {editingProduct && editingProduct.variants.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-2">Variants</h4>
              <div className="space-y-2">
                {editingProduct.variants.map((v) => (
                  <div key={v.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-50 text-sm">
                    <div>
                      <p className="font-medium">{v.name}</p>
                      <p className="text-xs text-slate-500">SKU: {v.sku}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{formatCurrency(v.price)}</p>
                      <p className="text-xs text-slate-500">Stock: {v.stock_quantity}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
