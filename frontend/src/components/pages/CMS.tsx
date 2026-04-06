import { useState, useEffect, useCallback } from 'react';
import { FileText, Search, Edit2 } from 'lucide-react';
import api from '../../services/api';
import type { NotificationTemplate } from '../../types';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import { useToast } from '../../contexts/ToastContext';

export default function CMS() {
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<NotificationTemplate | null>(null);
  const toast = useToast();
  const pageSize = 20;

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { page, page_size: pageSize };
      if (search) params.search = search;
      const res = await api.notifications.getTemplates(params);
      setTemplates(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load templates');
    } finally {
      setLoading(false);
    }
  }, [page, search, toast]);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);

  const columns: Column<NotificationTemplate>[] = [
    { key: 'name', label: 'Template Name', sortable: true, render: (r) => <span className="font-medium text-slate-800">{r.name}</span> },
    { key: 'event', label: 'Trigger Event', render: (r) => <Badge>{r.event.replace(/_/g, ' ')}</Badge> },
    { key: 'channel', label: 'Channel', render: (r) => (
      <Badge variant={r.channel === 'EMAIL' ? 'info' : r.channel === 'SMS' ? 'warning' : 'default'}>{r.channel}</Badge>
    )},
    { key: 'subject', label: 'Subject', render: (r) => <span className="text-sm truncate max-w-[250px] block">{r.subject}</span> },
    { key: 'is_active', label: 'Status', render: (r) => <Badge variant={r.is_active ? 'success' : 'error'}>{r.is_active ? 'Active' : 'Inactive'}</Badge> },
    {
      key: 'actions',
      label: '',
      render: (r) => (
        <Button variant="ghost" size="sm" icon={<Edit2 className="h-4 w-4" />} onClick={(e) => { e.stopPropagation(); setSelected(r); }}>
          View
        </Button>
      ),
    },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center gap-2">
        <FileText className="h-6 w-6 text-primary-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Content Management</h2>
          <p className="text-sm text-slate-500">Notification templates and content</p>
        </div>
      </div>

      <div className="card p-4">
        <Input
          placeholder="Search templates..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          icon={<Search className="h-4 w-4" />}
        />
      </div>

      <DataTable
        columns={columns}
        data={templates}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onRowClick={setSelected}
        loading={loading}
        keyExtractor={(r) => r.id}
        emptyMessage="No templates found"
      />

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.name ?? ''} size="lg">
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={selected.channel === 'EMAIL' ? 'info' : 'warning'}>{selected.channel}</Badge>
              <Badge>{selected.event.replace(/_/g, ' ')}</Badge>
              <Badge variant={selected.is_active ? 'success' : 'error'}>{selected.is_active ? 'Active' : 'Inactive'}</Badge>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Subject</p>
              <p className="text-sm font-medium bg-slate-50 p-3 rounded-lg">{selected.subject}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Body</p>
              <pre className="text-sm bg-slate-50 p-3 rounded-lg whitespace-pre-wrap font-sans max-h-64 overflow-y-auto">{selected.body}</pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
