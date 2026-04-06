import { useState, useEffect, useCallback } from 'react';
import { Megaphone, Plus, BarChart3, Mail, MousePointerClick, Users } from 'lucide-react';
import api from '../../services/api';
import type { Campaign } from '../../types';
import { formatDate } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Modal from '../ui/Modal';
import { Card, CardBody } from '../ui/Card';
import { useToast } from '../../contexts/ToastContext';

export default function Promotions() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Campaign | null>(null);
  const toast = useToast();
  const pageSize = 20;

  const fetchCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.engagement.getCampaigns({ page, page_size: pageSize });
      setCampaigns(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load campaigns');
    } finally {
      setLoading(false);
    }
  }, [page, toast]);

  useEffect(() => { fetchCampaigns(); }, [fetchCampaigns]);

  const getStatusVariant = (s: string) => {
    if (s === 'ACTIVE' || s === 'COMPLETED') return 'success' as const;
    if (s === 'DRAFT') return 'default' as const;
    if (s === 'SCHEDULED') return 'info' as const;
    if (s === 'PAUSED') return 'warning' as const;
    return 'default' as const;
  };

  const columns: Column<Campaign>[] = [
    {
      key: 'name',
      label: 'Campaign',
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-medium text-slate-800">{r.name}</p>
          <p className="text-xs text-slate-500">{r.type}</p>
        </div>
      ),
    },
    { key: 'status', label: 'Status', render: (r) => <Badge variant={getStatusVariant(r.status)}>{r.status}</Badge> },
    {
      key: 'audience_count',
      label: 'Audience',
      render: (r) => (
        <span className="flex items-center gap-1 text-sm"><Users className="h-3 w-3 text-slate-400" />{r.audience_count.toLocaleString()}</span>
      ),
    },
    {
      key: 'sent_count',
      label: 'Sent',
      render: (r) => (
        <span className="flex items-center gap-1 text-sm"><Mail className="h-3 w-3 text-slate-400" />{r.sent_count.toLocaleString()}</span>
      ),
    },
    {
      key: 'opened_count',
      label: 'Opens',
      render: (r) => {
        const rate = r.sent_count > 0 ? ((r.opened_count / r.sent_count) * 100).toFixed(1) : '0';
        return <span className="text-sm">{r.opened_count.toLocaleString()} <span className="text-xs text-slate-400">({rate}%)</span></span>;
      },
    },
    {
      key: 'clicked_count',
      label: 'Clicks',
      render: (r) => {
        const rate = r.sent_count > 0 ? ((r.clicked_count / r.sent_count) * 100).toFixed(1) : '0';
        return <span className="text-sm">{r.clicked_count.toLocaleString()} <span className="text-xs text-slate-400">({rate}%)</span></span>;
      },
    },
    { key: 'start_date', label: 'Start', render: (r) => formatDate(r.start_date) },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Megaphone className="h-6 w-6 text-primary-600" />
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Promotions</h2>
            <p className="text-sm text-slate-500">Campaigns and marketing automation</p>
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={campaigns}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onRowClick={setSelected}
        loading={loading}
        keyExtractor={(r) => r.id}
        emptyMessage="No campaigns found"
      />

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.name ?? ''} size="lg">
        {selected && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={getStatusVariant(selected.status)}>{selected.status}</Badge>
              <Badge>{selected.type}</Badge>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card>
                <CardBody className="text-center p-4">
                  <Mail className="h-5 w-5 mx-auto text-blue-500 mb-1" />
                  <p className="text-xl font-bold">{selected.sent_count.toLocaleString()}</p>
                  <p className="text-xs text-slate-500">Sent</p>
                </CardBody>
              </Card>
              <Card>
                <CardBody className="text-center p-4">
                  <BarChart3 className="h-5 w-5 mx-auto text-green-500 mb-1" />
                  <p className="text-xl font-bold">{selected.opened_count.toLocaleString()}</p>
                  <p className="text-xs text-slate-500">Opened ({selected.sent_count > 0 ? ((selected.opened_count / selected.sent_count) * 100).toFixed(1) : 0}%)</p>
                </CardBody>
              </Card>
              <Card>
                <CardBody className="text-center p-4">
                  <MousePointerClick className="h-5 w-5 mx-auto text-amber-500 mb-1" />
                  <p className="text-xl font-bold">{selected.clicked_count.toLocaleString()}</p>
                  <p className="text-xs text-slate-500">Clicked ({selected.sent_count > 0 ? ((selected.clicked_count / selected.sent_count) * 100).toFixed(1) : 0}%)</p>
                </CardBody>
              </Card>
              <Card>
                <CardBody className="text-center p-4">
                  <Users className="h-5 w-5 mx-auto text-purple-500 mb-1" />
                  <p className="text-xl font-bold">{selected.audience_count.toLocaleString()}</p>
                  <p className="text-xs text-slate-500">Audience</p>
                </CardBody>
              </Card>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-slate-500">Start Date</p>
                <p className="font-medium">{formatDate(selected.start_date)}</p>
              </div>
              <div>
                <p className="text-slate-500">End Date</p>
                <p className="font-medium">{selected.end_date ? formatDate(selected.end_date) : 'Ongoing'}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
