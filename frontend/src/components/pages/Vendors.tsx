import { useState } from 'react';
import { Factory, Clock, CheckCircle, Loader2 } from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { Card, CardHeader, CardBody } from '../ui/Card';

const MOCK_VENDORS = [
  { id: 1, name: 'PrintHub India', type: 'DTG Printing', location: 'Mumbai', status: 'ACTIVE', jobs_completed: 234, avg_turnaround: '2.5 days' },
  { id: 2, name: 'EmbroidCraft', type: 'Embroidery', location: 'Delhi', status: 'ACTIVE', jobs_completed: 156, avg_turnaround: '3 days' },
  { id: 3, name: 'SublimaTech', type: 'Sublimation', location: 'Bangalore', status: 'ACTIVE', jobs_completed: 89, avg_turnaround: '1.5 days' },
  { id: 4, name: 'LaserEdge', type: 'Laser Engraving', location: 'Hyderabad', status: 'INACTIVE', jobs_completed: 45, avg_turnaround: '4 days' },
];

const MOCK_JOBS = [
  { id: 1, job_number: 'JOB-2001', vendor: 'PrintHub India', product: 'Custom T-Shirt - Navy', quantity: 50, status: 'IN_PRODUCTION', created: '2 hours ago' },
  { id: 2, job_number: 'JOB-2002', vendor: 'EmbroidCraft', product: 'Polo Shirt - Logo', quantity: 25, status: 'ARTWORK_APPROVED', created: '5 hours ago' },
  { id: 3, job_number: 'JOB-2003', vendor: 'SublimaTech', product: 'Custom Mug Set', quantity: 100, status: 'SHIPPED', created: '1 day ago' },
  { id: 4, job_number: 'JOB-2004', vendor: 'PrintHub India', product: 'Hoodie - Custom Print', quantity: 30, status: 'PENDING_ARTWORK', created: '3 hours ago' },
  { id: 5, job_number: 'JOB-2005', vendor: 'EmbroidCraft', product: 'Cap - Embroidered', quantity: 75, status: 'QUALITY_CHECK', created: '12 hours ago' },
];

const JOB_STATUS_ORDER = ['PENDING_ARTWORK', 'ARTWORK_APPROVED', 'IN_PRODUCTION', 'QUALITY_CHECK', 'SHIPPED', 'DELIVERED'];

const getJobStatusVariant = (s: string) => {
  if (s === 'SHIPPED' || s === 'DELIVERED') return 'success' as const;
  if (s === 'IN_PRODUCTION' || s === 'QUALITY_CHECK') return 'info' as const;
  if (s === 'ARTWORK_APPROVED') return 'warning' as const;
  return 'default' as const;
};

export default function Vendors() {
  const [tab, setTab] = useState<'vendors' | 'jobs'>('vendors');

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center gap-2">
        <Factory className="h-6 w-6 text-primary-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Vendors</h2>
          <p className="text-sm text-slate-500">Print vendors and production job management</p>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {(['vendors', 'jobs'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition capitalize ${tab === t ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {t === 'vendors' ? 'Print Vendors' : 'Production Jobs'}
          </button>
        ))}
      </div>

      {tab === 'vendors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MOCK_VENDORS.map((v) => (
            <Card key={v.id}>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-slate-800">{v.name}</h3>
                    <p className="text-xs text-slate-500">{v.type} | {v.location}</p>
                    <Badge variant={v.status === 'ACTIVE' ? 'success' : 'error'} className="mt-2">{v.status}</Badge>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-bold text-slate-900">{v.jobs_completed}</p>
                    <p className="text-xs text-slate-500">jobs completed</p>
                    <p className="text-xs text-slate-500 mt-1">Avg: {v.avg_turnaround}</p>
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {tab === 'jobs' && (
        <div className="space-y-4">
          {MOCK_JOBS.map((job) => (
            <Card key={job.id}>
              <CardBody>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-800">{job.job_number}</span>
                      <Badge variant={getJobStatusVariant(job.status)}>{job.status.replace(/_/g, ' ')}</Badge>
                    </div>
                    <p className="text-sm text-slate-600 mt-1">{job.product}</p>
                    <p className="text-xs text-slate-500">Vendor: {job.vendor} | Qty: {job.quantity}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">{job.created}</p>
                    <div className="mt-2 flex gap-1">
                      {JOB_STATUS_ORDER.map((s, i) => {
                        const currentIdx = JOB_STATUS_ORDER.indexOf(job.status);
                        const done = i <= currentIdx;
                        return (
                          <div
                            key={s}
                            className={`h-1.5 w-6 rounded-full ${done ? 'bg-primary-500' : 'bg-slate-200'}`}
                            title={s.replace(/_/g, ' ')}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
