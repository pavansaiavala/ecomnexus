import { useState, useEffect, useCallback } from 'react';
import { Zap, Gift, Share2, ToggleLeft, ToggleRight } from 'lucide-react';
import api from '../../services/api';
import type { LoyaltyProgram } from '../../types';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { Card, CardHeader, CardBody } from '../ui/Card';
import { useToast } from '../../contexts/ToastContext';

const TABS = ['Automation Flows', 'Loyalty Programs', 'Referral Codes'] as const;

const MOCK_FLOWS = [
  { id: 1, name: 'Abandoned Cart Recovery', trigger: 'CART_ABANDONED', steps: 3, status: 'ACTIVE', executions: 1245 },
  { id: 2, name: 'Post-Purchase Follow-up', trigger: 'ORDER_DELIVERED', steps: 2, status: 'ACTIVE', executions: 3456 },
  { id: 3, name: 'Win-back Campaign', trigger: 'CUSTOMER_INACTIVE_30D', steps: 4, status: 'PAUSED', executions: 678 },
  { id: 4, name: 'Review Request', trigger: 'ORDER_DELIVERED_3D', steps: 1, status: 'ACTIVE', executions: 2890 },
  { id: 5, name: 'Low Stock Alert', trigger: 'STOCK_BELOW_THRESHOLD', steps: 2, status: 'ACTIVE', executions: 156 },
];

const MOCK_REFERRALS = [
  { id: 1, code: 'FRIEND20', discount: '20%', uses: 345, max_uses: 1000, status: 'ACTIVE' },
  { id: 2, code: 'WELCOME10', discount: '10%', uses: 1000, max_uses: 1000, status: 'EXHAUSTED' },
  { id: 3, code: 'VIP30', discount: '30%', uses: 23, max_uses: 50, status: 'ACTIVE' },
  { id: 4, code: 'LAUNCH50', discount: '50%', uses: 500, max_uses: 500, status: 'EXPIRED' },
];

export default function AutomationHub() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Automation Flows');
  const [loyaltyPrograms, setLoyaltyPrograms] = useState<LoyaltyProgram[]>([]);
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  const fetchLoyalty = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.engagement.getLoyaltyPrograms({ page_size: 50 });
      setLoyaltyPrograms(res.results);
    } catch {
      toast.error('Failed to load loyalty programs');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (tab === 'Loyalty Programs') fetchLoyalty();
  }, [tab, fetchLoyalty]);

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center gap-2">
        <Zap className="h-6 w-6 text-primary-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Automation Hub</h2>
          <p className="text-sm text-slate-500">Flows, loyalty, and referral management</p>
        </div>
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

      {tab === 'Automation Flows' && (
        <div className="space-y-3">
          {MOCK_FLOWS.map((flow) => (
            <Card key={flow.id}>
              <CardBody>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="h-10 w-10 rounded-lg bg-primary-50 flex items-center justify-center">
                      <Zap className="h-5 w-5 text-primary-600" />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800">{flow.name}</p>
                      <p className="text-xs text-slate-500">Trigger: {flow.trigger.replace(/_/g, ' ')} | {flow.steps} steps</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right text-sm">
                      <p className="font-medium">{flow.executions.toLocaleString()}</p>
                      <p className="text-xs text-slate-500">executions</p>
                    </div>
                    <Badge variant={flow.status === 'ACTIVE' ? 'success' : 'warning'}>{flow.status}</Badge>
                    <button className="text-slate-400 hover:text-slate-600 transition">
                      {flow.status === 'ACTIVE' ? <ToggleRight className="h-6 w-6 text-green-500" /> : <ToggleLeft className="h-6 w-6" />}
                    </button>
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {tab === 'Loyalty Programs' && (
        <div className="space-y-4">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-24 bg-slate-100 rounded-xl animate-pulse" />)}
            </div>
          ) : loyaltyPrograms.length === 0 ? (
            <div className="card p-12 text-center text-slate-400">
              <Gift className="h-12 w-12 mx-auto mb-3" />
              <p className="text-sm">No loyalty programs configured</p>
            </div>
          ) : (
            loyaltyPrograms.map((lp) => (
              <Card key={lp.id}>
                <CardBody>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="h-10 w-10 rounded-lg bg-amber-50 flex items-center justify-center">
                        <Gift className="h-5 w-5 text-amber-600" />
                      </div>
                      <div>
                        <p className="font-semibold text-slate-800">{lp.name}</p>
                        <p className="text-xs text-slate-500">{lp.points_per_rupee} pts/rupee | Redemption: {lp.redemption_rate}x</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right text-sm">
                        <p className="font-medium">{lp.members_count.toLocaleString()}</p>
                        <p className="text-xs text-slate-500">members</p>
                      </div>
                      <Badge variant={lp.is_active ? 'success' : 'warning'}>{lp.is_active ? 'Active' : 'Inactive'}</Badge>
                    </div>
                  </div>
                </CardBody>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'Referral Codes' && (
        <div className="space-y-3">
          {MOCK_REFERRALS.map((ref) => (
            <Card key={ref.id}>
              <CardBody>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="h-10 w-10 rounded-lg bg-purple-50 flex items-center justify-center">
                      <Share2 className="h-5 w-5 text-purple-600" />
                    </div>
                    <div>
                      <p className="font-mono font-semibold text-slate-800">{ref.code}</p>
                      <p className="text-xs text-slate-500">Discount: {ref.discount}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right text-sm">
                      <p className="font-medium">{ref.uses} / {ref.max_uses}</p>
                      <p className="text-xs text-slate-500">uses</p>
                    </div>
                    <div className="w-20">
                      <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div className="h-full bg-primary-500 rounded-full" style={{ width: `${(ref.uses / ref.max_uses) * 100}%` }} />
                      </div>
                    </div>
                    <Badge variant={ref.status === 'ACTIVE' ? 'success' : ref.status === 'EXHAUSTED' ? 'warning' : 'error'}>{ref.status}</Badge>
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
