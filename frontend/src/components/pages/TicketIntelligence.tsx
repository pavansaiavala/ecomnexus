import { useState, useEffect, useCallback } from 'react';
import { Brain, CheckCircle, Edit3, Search, AlertTriangle } from 'lucide-react';
import api from '../../services/api';
import type { Ticket } from '../../types';
import { formatDateTime } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Modal from '../ui/Modal';
import { useToast } from '../../contexts/ToastContext';

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'AWAITING_CUSTOMER', label: 'Awaiting Customer' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'CLOSED', label: 'Closed' },
];

const PRIORITY_OPTIONS = [
  { value: '', label: 'All Priorities' },
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
  { value: 'URGENT', label: 'Urgent' },
];

export default function TicketIntelligence() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideResolution, setOverrideResolution] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const toast = useToast();
  const pageSize = 20;

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      if (statusFilter) params.status = statusFilter;
      if (priorityFilter) params.priority = priorityFilter;
      const res = await api.tickets.getTickets(params);
      setTickets(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load tickets');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, priorityFilter, toast]);

  useEffect(() => { fetchTickets(); }, [fetchTickets]);

  const handleConfirm = async (id: number) => {
    setActionLoading(true);
    try {
      const updated = await api.tickets.confirmTicket(id);
      setSelected(updated);
      toast.success('Ticket confirmed');
      fetchTickets();
    } catch {
      toast.error('Failed to confirm ticket');
    } finally {
      setActionLoading(false);
    }
  };

  const handleOverride = async () => {
    if (!selected || !overrideResolution.trim()) return;
    setActionLoading(true);
    try {
      const updated = await api.tickets.overrideTicket(selected.id, { resolution: overrideResolution });
      setSelected(updated);
      setOverrideOpen(false);
      setOverrideResolution('');
      toast.success('Ticket overridden');
      fetchTickets();
    } catch {
      toast.error('Failed to override ticket');
    } finally {
      setActionLoading(false);
    }
  };

  const getPriorityVariant = (p: string) => {
    if (p === 'URGENT') return 'error' as const;
    if (p === 'HIGH') return 'warning' as const;
    if (p === 'MEDIUM') return 'info' as const;
    return 'default' as const;
  };

  const getStatusVariant = (s: string) => {
    if (s === 'RESOLVED' || s === 'CLOSED') return 'success' as const;
    if (s === 'IN_PROGRESS') return 'info' as const;
    if (s === 'AWAITING_CUSTOMER') return 'warning' as const;
    return 'default' as const;
  };

  const columns: Column<Ticket>[] = [
    { key: 'ticket_number', label: 'Ticket #', sortable: true, render: (r) => <span className="font-mono">{r.ticket_number}</span> },
    {
      key: 'subject',
      label: 'Subject',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-800 truncate max-w-[250px]">{r.subject}</p>
          <p className="text-xs text-slate-500">{r.category}</p>
        </div>
      ),
    },
    { key: 'order_number', label: 'Order', render: (r) => r.order_number ?? '-' },
    { key: 'priority', label: 'Priority', render: (r) => <Badge variant={getPriorityVariant(r.priority)}>{r.priority}</Badge> },
    { key: 'status', label: 'Status', render: (r) => <Badge variant={getStatusVariant(r.status)}>{r.status.replace(/_/g, ' ')}</Badge> },
    {
      key: 'assigned_to',
      label: 'Assigned',
      render: (r) => r.assigned_to ? `${r.assigned_to.first_name} ${r.assigned_to.last_name}` : <span className="text-slate-400">Unassigned</span>,
    },
    { key: 'created_at', label: 'Created', render: (r) => formatDateTime(r.created_at) },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center gap-2">
        <Brain className="h-6 w-6 text-primary-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Ticket Intelligence</h2>
          <p className="text-sm text-slate-500">AI-powered ticket analysis and resolution</p>
        </div>
      </div>

      <div className="card p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <Input
            placeholder="Search tickets..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            icon={<Search className="h-4 w-4" />}
          />
        </div>
        <div className="w-44">
          <Select options={STATUS_OPTIONS} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} />
        </div>
        <div className="w-40">
          <Select options={PRIORITY_OPTIONS} value={priorityFilter} onChange={(e) => { setPriorityFilter(e.target.value); setPage(1); }} />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={tickets}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onRowClick={setSelected}
        loading={loading}
        keyExtractor={(r) => r.id}
        emptyMessage="No tickets found"
      />

      <Modal open={!!selected && !overrideOpen} onClose={() => setSelected(null)} title={`Ticket ${selected?.ticket_number ?? ''}`} size="lg">
        {selected && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={getPriorityVariant(selected.priority)}>{selected.priority}</Badge>
              <Badge variant={getStatusVariant(selected.status)}>{selected.status.replace(/_/g, ' ')}</Badge>
              <Badge>{selected.category}</Badge>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-1">Subject</h4>
              <p className="text-sm">{selected.subject}</p>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-1">Description</h4>
              <p className="text-sm bg-slate-50 p-3 rounded-lg whitespace-pre-wrap">{selected.description}</p>
            </div>

            {selected.resolution && (
              <div>
                <h4 className="text-sm font-semibold text-slate-700 mb-1">Resolution</h4>
                <p className="text-sm bg-green-50 p-3 rounded-lg border border-green-100">{selected.resolution}</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-slate-500">Order</p>
                <p className="font-medium">{selected.order_number ?? 'N/A'}</p>
              </div>
              <div>
                <p className="text-slate-500">Customer</p>
                <p className="font-medium">{selected.customer ? `${selected.customer.first_name} ${selected.customer.last_name}` : 'N/A'}</p>
              </div>
              <div>
                <p className="text-slate-500">Created By</p>
                <p className="font-medium">{selected.created_by.first_name} {selected.created_by.last_name}</p>
              </div>
              <div>
                <p className="text-slate-500">Assigned To</p>
                <p className="font-medium">{selected.assigned_to ? `${selected.assigned_to.first_name} ${selected.assigned_to.last_name}` : 'Unassigned'}</p>
              </div>
            </div>

            {!['RESOLVED', 'CLOSED'].includes(selected.status) && (
              <div className="flex items-center gap-2 border-t border-slate-100 pt-4">
                <Button
                  size="sm"
                  icon={<CheckCircle className="h-4 w-4" />}
                  loading={actionLoading}
                  onClick={() => handleConfirm(selected.id)}
                >
                  Confirm AI Verdict
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Edit3 className="h-4 w-4" />}
                  onClick={() => setOverrideOpen(true)}
                >
                  Override
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={overrideOpen} onClose={() => setOverrideOpen(false)} title="Override Ticket Resolution" size="md">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Provide a manual resolution to override the AI verdict for ticket {selected?.ticket_number}.</p>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Resolution</label>
            <textarea
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={4}
              value={overrideResolution}
              onChange={(e) => setOverrideResolution(e.target.value)}
              placeholder="Enter your resolution..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setOverrideOpen(false)}>Cancel</Button>
            <Button size="sm" loading={actionLoading} onClick={handleOverride} disabled={!overrideResolution.trim()}>Submit Override</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
