import { useState, useEffect, useCallback } from 'react';
import { Search, Truck, MapPin, AlertTriangle, FileText, Clock } from 'lucide-react';
import api from '../../services/api';
import type { Shipment, NDR, Manifest, Carrier } from '../../types';
import { formatDate, formatDateTime } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Modal from '../ui/Modal';
import { useToast } from '../../contexts/ToastContext';

const TABS = ['Shipments', 'NDR', 'Manifests'] as const;

export default function Logistics() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Shipments');
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [ndrs, setNdrs] = useState<NDR[]>([]);
  const [manifests, setManifests] = useState<Manifest[]>([]);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [carrierFilter, setCarrierFilter] = useState('');
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const toast = useToast();
  const pageSize = 20;

  const fetchCarriers = useCallback(async () => {
    try {
      const res = await api.logistics.getCarriers({ page_size: 50 });
      setCarriers(res.results);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { fetchCarriers(); }, [fetchCarriers]);

  const fetchShipments = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      if (carrierFilter) params.carrier = carrierFilter;
      const res = await api.logistics.getShipments(params);
      setShipments(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load shipments');
    } finally {
      setLoading(false);
    }
  }, [page, search, carrierFilter, toast]);

  const fetchNDRs = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      const res = await api.logistics.getNDRs(params);
      setNdrs(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load NDRs');
    } finally {
      setLoading(false);
    }
  }, [page, search, toast]);

  const fetchManifests = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      const res = await api.logistics.getManifests(params);
      setManifests(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load manifests');
    } finally {
      setLoading(false);
    }
  }, [page, toast]);

  useEffect(() => { setPage(1); }, [tab]);

  useEffect(() => {
    if (tab === 'Shipments') fetchShipments();
    else if (tab === 'NDR') fetchNDRs();
    else fetchManifests();
  }, [tab, fetchShipments, fetchNDRs, fetchManifests]);

  const carrierOptions = [
    { value: '', label: 'All Carriers' },
    ...carriers.map((c) => ({ value: String(c.id), label: c.name })),
  ];

  const shipmentColumns: Column<Shipment>[] = [
    { key: 'awb_number', label: 'AWB', sortable: true, render: (r) => <span className="font-mono text-sm">{r.awb_number}</span> },
    { key: 'order_number', label: 'Order #' },
    { key: 'carrier', label: 'Carrier', render: (r) => <Badge variant="info">{r.carrier.name}</Badge> },
    {
      key: 'status',
      label: 'Status',
      render: (r) => {
        const color = r.status === 'DELIVERED' ? 'success' : r.status === 'IN_TRANSIT' ? 'info' : r.status === 'RTO' ? 'error' : 'warning';
        return <Badge variant={color}>{r.status}</Badge>;
      },
    },
    { key: 'weight', label: 'Weight', render: (r) => `${r.weight} kg` },
    { key: 'estimated_delivery', label: 'Est. Delivery', render: (r) => r.estimated_delivery ? formatDate(r.estimated_delivery) : '-' },
    { key: 'created_at', label: 'Created', render: (r) => formatDate(r.created_at) },
  ];

  const ndrColumns: Column<NDR>[] = [
    { key: 'awb_number', label: 'AWB', render: (r) => <span className="font-mono text-sm">{r.awb_number}</span> },
    { key: 'order_number', label: 'Order #' },
    { key: 'reason', label: 'Reason', render: (r) => <span className="text-sm">{r.reason}</span> },
    { key: 'attempts', label: 'Attempts', render: (r) => <span className="font-semibold">{r.attempts}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (r) => {
        const color = r.status === 'RESOLVED' ? 'success' : r.status === 'ACTION_REQUIRED' ? 'error' : 'warning';
        return <Badge variant={color}>{r.status}</Badge>;
      },
    },
    { key: 'action_taken', label: 'Action', render: (r) => r.action_taken ?? '-' },
    { key: 'created_at', label: 'Date', render: (r) => formatDate(r.created_at) },
  ];

  const manifestColumns: Column<Manifest>[] = [
    { key: 'manifest_number', label: 'Manifest #', render: (r) => <span className="font-mono">{r.manifest_number}</span> },
    { key: 'carrier', label: 'Carrier', render: (r) => <Badge variant="info">{r.carrier.name}</Badge> },
    { key: 'shipment_count', label: 'Shipments', render: (r) => <span className="font-semibold">{r.shipment_count}</span> },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge variant={r.status === 'CLOSED' ? 'success' : 'warning'}>{r.status}</Badge>,
    },
    { key: 'generated_at', label: 'Generated', render: (r) => formatDate(r.generated_at) },
    {
      key: 'pdf',
      label: '',
      render: (r) => r.pdf_url ? (
        <a href={r.pdf_url} target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:underline text-sm flex items-center gap-1">
          <FileText className="h-3 w-3" /> PDF
        </a>
      ) : null,
    },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Logistics</h2>
        <p className="text-sm text-slate-500">Shipment tracking and management</p>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition ${tab === t ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab !== 'Manifests' && (
        <div className="card p-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder={tab === 'Shipments' ? 'Search AWB, order #...' : 'Search AWB...'}
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              icon={<Search className="h-4 w-4" />}
            />
          </div>
          {tab === 'Shipments' && (
            <div className="w-48">
              <Select options={carrierOptions} value={carrierFilter} onChange={(e) => { setCarrierFilter(e.target.value); setPage(1); }} />
            </div>
          )}
        </div>
      )}

      {tab === 'Shipments' && (
        <DataTable
          columns={shipmentColumns}
          data={shipments}
          totalCount={totalCount}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onRowClick={setSelectedShipment}
          loading={loading}
          keyExtractor={(r) => r.id}
          emptyMessage="No shipments found"
        />
      )}
      {tab === 'NDR' && (
        <DataTable
          columns={ndrColumns}
          data={ndrs}
          totalCount={totalCount}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          loading={loading}
          keyExtractor={(r) => r.id}
          emptyMessage="No NDRs found"
        />
      )}
      {tab === 'Manifests' && (
        <DataTable
          columns={manifestColumns}
          data={manifests}
          totalCount={totalCount}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          loading={loading}
          keyExtractor={(r) => r.id}
          emptyMessage="No manifests found"
        />
      )}

      <Modal open={!!selectedShipment} onClose={() => setSelectedShipment(null)} title={`Shipment ${selectedShipment?.awb_number ?? ''}`} size="lg">
        {selectedShipment && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-slate-500">Order</p>
                <p className="font-medium">{selectedShipment.order_number}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Carrier</p>
                <p className="font-medium">{selectedShipment.carrier.name}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <Badge variant={selectedShipment.status === 'DELIVERED' ? 'success' : 'info'}>{selectedShipment.status}</Badge>
              </div>
              <div>
                <p className="text-xs text-slate-500">Weight</p>
                <p className="font-medium">{selectedShipment.weight} kg</p>
              </div>
              {selectedShipment.estimated_delivery && (
                <div>
                  <p className="text-xs text-slate-500">Est. Delivery</p>
                  <p className="font-medium">{formatDate(selectedShipment.estimated_delivery)}</p>
                </div>
              )}
              {selectedShipment.delivered_at && (
                <div>
                  <p className="text-xs text-slate-500">Delivered At</p>
                  <p className="font-medium">{formatDateTime(selectedShipment.delivered_at)}</p>
                </div>
              )}
            </div>

            {selectedShipment.shipping_label_url && (
              <a href={selectedShipment.shipping_label_url} target="_blank" rel="noopener noreferrer">
                <Button variant="secondary" size="sm" icon={<FileText className="h-4 w-4" />}>Download Label</Button>
              </a>
            )}

            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-1">
                <Clock className="h-4 w-4" /> Tracking Timeline
              </h4>
              {selectedShipment.tracking_events.length > 0 ? (
                <div className="relative pl-6 space-y-4">
                  <div className="absolute left-2 top-2 bottom-2 w-0.5 bg-slate-200" />
                  {selectedShipment.tracking_events.map((evt, i) => (
                    <div key={i} className="relative">
                      <div className={`absolute -left-4 top-1 h-3 w-3 rounded-full border-2 ${i === 0 ? 'bg-primary-600 border-primary-600' : 'bg-white border-slate-300'}`} />
                      <div>
                        <p className="text-sm font-medium text-slate-800">{evt.status}</p>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span>{formatDateTime(evt.timestamp)}</span>
                          {evt.location && <span className="flex items-center gap-0.5"><MapPin className="h-3 w-3" />{evt.location}</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No tracking events yet</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
