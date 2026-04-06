import { useState, useEffect, useCallback } from 'react';
import { Search, Filter, X, Eye, Ban, ChevronRight } from 'lucide-react';
import api from '../../services/api';
import type { Order, OrderStatus } from '../../types';
import { formatCurrency, formatDate, formatDateTime } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Modal from '../ui/Modal';
import { useToast } from '../../contexts/ToastContext';

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'PENDING_PAYMENT', label: 'Pending Payment' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'PACKED', label: 'Packed' },
  { value: 'SHIPPED', label: 'Shipped' },
  { value: 'IN_LOGISTICS', label: 'In Logistics' },
  { value: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'RTO_INITIATED', label: 'RTO Initiated' },
];

const CHANNEL_OPTIONS = [
  { value: '', label: 'All Channels' },
  { value: 'WEBSITE', label: 'Website' },
  { value: 'AMAZON', label: 'Amazon' },
  { value: 'FLIPKART', label: 'Flipkart' },
  { value: 'MANUAL', label: 'Manual' },
];

const TRANSITIONS: Record<string, { next: OrderStatus; label: string }[]> = {
  PENDING_PAYMENT: [{ next: 'CONFIRMED', label: 'Confirm' }],
  CONFIRMED: [{ next: 'PROCESSING', label: 'Start Processing' }],
  PROCESSING: [{ next: 'PACKED', label: 'Mark Packed' }],
  PACKED: [{ next: 'READY_FOR_PICKUP', label: 'Ready for Pickup' }],
  READY_FOR_PICKUP: [{ next: 'SHIPPED', label: 'Mark Shipped' }],
  SHIPPED: [{ next: 'IN_LOGISTICS', label: 'In Logistics' }],
  IN_LOGISTICS: [{ next: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' }],
  OUT_FOR_DELIVERY: [{ next: 'DELIVERED', label: 'Mark Delivered' }],
};

export default function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const toast = useToast();
  const pageSize = 20;

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;
      if (channelFilter) params.channel = channelFilter;
      const res = await api.orders.getOrders(params);
      setOrders(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, channelFilter, toast]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  const openDetail = async (order: Order) => {
    setDetailLoading(true);
    setSelectedOrder(order);
    try {
      const full = await api.orders.getOrder(order.id);
      setSelectedOrder(full);
    } catch {
      toast.error('Failed to load order details');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleTransition = async (id: number, status: OrderStatus) => {
    setActionLoading(true);
    try {
      const updated = await api.orders.transitionOrder(id, status);
      setSelectedOrder(updated);
      toast.success(`Order moved to ${status.replace(/_/g, ' ')}`);
      fetchOrders();
    } catch {
      toast.error('Failed to transition order');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!selectedOrder) return;
    setActionLoading(true);
    try {
      await api.orders.cancelOrder(selectedOrder.id, cancelReason);
      toast.success('Order cancelled');
      setCancelModalOpen(false);
      setCancelReason('');
      setSelectedOrder(null);
      fetchOrders();
    } catch {
      toast.error('Failed to cancel order');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchOrders();
  };

  const columns: Column<Order>[] = [
    { key: 'order_number', label: 'Order #', sortable: true },
    {
      key: 'customer',
      label: 'Customer',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-800">{r.customer.first_name} {r.customer.last_name}</p>
          <p className="text-xs text-slate-500">{r.customer.phone}</p>
        </div>
      ),
    },
    { key: 'channel', label: 'Channel', render: (r) => <Badge variant="info">{r.channel}</Badge> },
    { key: 'status', label: 'Status', render: (r) => <Badge status={r.status} /> },
    {
      key: 'grand_total',
      label: 'Total',
      sortable: true,
      render: (r) => <span className="font-semibold">{formatCurrency(r.grand_total)}</span>,
    },
    { key: 'payment_status', label: 'Payment', render: (r) => (
      <Badge variant={r.payment_status === 'PAID' ? 'success' : 'warning'}>{r.payment_status}</Badge>
    )},
    { key: 'placed_at', label: 'Date', sortable: true, render: (r) => formatDate(r.placed_at) },
    {
      key: 'actions',
      label: '',
      render: (r) => (
        <Button variant="ghost" size="sm" icon={<Eye className="h-4 w-4" />} onClick={(e) => { e.stopPropagation(); openDetail(r); }}>
          View
        </Button>
      ),
    },
  ];

  const transitions = selectedOrder ? TRANSITIONS[selectedOrder.status] ?? [] : [];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Orders</h2>
          <p className="text-sm text-slate-500">{totalCount} total orders</p>
        </div>
      </div>

      <div className="card p-4">
        <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder="Search order #, customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search className="h-4 w-4" />}
            />
          </div>
          <div className="w-48">
            <Select
              options={STATUS_OPTIONS}
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            />
          </div>
          <div className="w-44">
            <Select
              options={CHANNEL_OPTIONS}
              value={channelFilter}
              onChange={(e) => { setChannelFilter(e.target.value); setPage(1); }}
            />
          </div>
          <Button type="submit" variant="secondary" size="md" icon={<Filter className="h-4 w-4" />}>
            Filter
          </Button>
          {(statusFilter || channelFilter || search) && (
            <Button
              type="button"
              variant="ghost"
              size="md"
              icon={<X className="h-4 w-4" />}
              onClick={() => { setSearch(''); setStatusFilter(''); setChannelFilter(''); setPage(1); }}
            >
              Clear
            </Button>
          )}
        </form>
      </div>

      <DataTable
        columns={columns}
        data={orders}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onRowClick={openDetail}
        loading={loading}
        keyExtractor={(r) => r.id}
        emptyMessage="No orders found"
      />

      <Modal open={!!selectedOrder} onClose={() => setSelectedOrder(null)} title={`Order ${selectedOrder?.order_number ?? ''}`} size="xl">
        {selectedOrder && (
          <div className="space-y-6">
            <div className="flex items-center gap-3 flex-wrap">
              <Badge status={selectedOrder.status} />
              <Badge variant={selectedOrder.payment_status === 'PAID' ? 'success' : 'warning'}>{selectedOrder.payment_status}</Badge>
              <Badge variant="info">{selectedOrder.channel}</Badge>
              <span className="ml-auto text-sm text-slate-500">{formatDateTime(selectedOrder.placed_at)}</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h4 className="text-sm font-semibold text-slate-500 mb-2">Customer</h4>
                <p className="text-sm font-medium">{selectedOrder.customer.first_name} {selectedOrder.customer.last_name}</p>
                <p className="text-xs text-slate-500">{selectedOrder.customer.email}</p>
                <p className="text-xs text-slate-500">{selectedOrder.customer.phone}</p>
              </div>
              <div>
                <h4 className="text-sm font-semibold text-slate-500 mb-2">Shipping Address</h4>
                <p className="text-sm">{selectedOrder.shipping_address.address_line_1}</p>
                {selectedOrder.shipping_address.address_line_2 && <p className="text-sm">{selectedOrder.shipping_address.address_line_2}</p>}
                <p className="text-sm">{selectedOrder.shipping_address.city}, {selectedOrder.shipping_address.state} {selectedOrder.shipping_address.pincode}</p>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-slate-500 mb-2">Line Items</h4>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left">
                    <th className="py-2 text-slate-500 font-medium">Product</th>
                    <th className="py-2 text-slate-500 font-medium">SKU</th>
                    <th className="py-2 text-slate-500 font-medium text-right">Qty</th>
                    <th className="py-2 text-slate-500 font-medium text-right">Price</th>
                    <th className="py-2 text-slate-500 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedOrder.line_items.map((item) => (
                    <tr key={item.id} className="border-b border-slate-50">
                      <td className="py-2">{item.product_name}<br /><span className="text-xs text-slate-400">{item.variant_name}</span></td>
                      <td className="py-2 text-slate-500">{item.sku}</td>
                      <td className="py-2 text-right">{item.quantity}</td>
                      <td className="py-2 text-right">{formatCurrency(item.unit_price)}</td>
                      <td className="py-2 text-right font-medium">{formatCurrency(item.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 space-y-1 text-sm text-right">
                <p>Subtotal: {formatCurrency(selectedOrder.subtotal)}</p>
                {selectedOrder.discount_total > 0 && <p className="text-green-600">Discount: -{formatCurrency(selectedOrder.discount_total)}</p>}
                <p>Tax: {formatCurrency(selectedOrder.tax_total)}</p>
                <p>Shipping: {formatCurrency(selectedOrder.shipping_charge)}</p>
                <p className="text-lg font-bold text-slate-900">Grand Total: {formatCurrency(selectedOrder.grand_total)}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap border-t border-slate-100 pt-4">
              {transitions.map((t) => (
                <Button
                  key={t.next}
                  size="sm"
                  loading={actionLoading}
                  icon={<ChevronRight className="h-4 w-4" />}
                  onClick={() => handleTransition(selectedOrder.id, t.next)}
                >
                  {t.label}
                </Button>
              ))}
              {!['CANCELLED', 'DELIVERED', 'RTO_DELIVERED'].includes(selectedOrder.status) && (
                <Button
                  variant="danger"
                  size="sm"
                  icon={<Ban className="h-4 w-4" />}
                  onClick={() => setCancelModalOpen(true)}
                >
                  Cancel Order
                </Button>
              )}
            </div>
            {detailLoading && <p className="text-xs text-slate-400">Loading full details...</p>}
          </div>
        )}
      </Modal>

      <Modal open={cancelModalOpen} onClose={() => setCancelModalOpen(false)} title="Cancel Order" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Are you sure you want to cancel order {selectedOrder?.order_number}?</p>
          <Input
            label="Cancellation Reason"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Enter reason..."
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setCancelModalOpen(false)}>Back</Button>
            <Button variant="danger" size="sm" loading={actionLoading} onClick={handleCancel}>Confirm Cancel</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
