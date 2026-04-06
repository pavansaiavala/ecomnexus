import { useState } from 'react';
import { Plug, CheckCircle, XCircle, RefreshCw, ExternalLink } from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { Card, CardHeader, CardBody } from '../ui/Card';
import { useToast } from '../../contexts/ToastContext';

const CARRIERS = [
  { name: 'Delhivery', code: 'DELHIVERY', connected: true, logo: 'DL' },
  { name: 'BlueDart', code: 'BLUEDART', connected: true, logo: 'BD' },
  { name: 'DTDC', code: 'DTDC', connected: false, logo: 'DT' },
  { name: 'Ecom Express', code: 'ECOM', connected: true, logo: 'EE' },
  { name: 'Shadowfax', code: 'SHADOWFAX', connected: false, logo: 'SF' },
  { name: 'Xpressbees', code: 'XPRESSBEES', connected: true, logo: 'XB' },
  { name: 'Amazon Shipping', code: 'AMAZON_SHIP', connected: false, logo: 'AM' },
  { name: 'India Post', code: 'INDIAPOST', connected: false, logo: 'IP' },
  { name: 'Shiprocket', code: 'SHIPROCKET', connected: true, logo: 'SR' },
  { name: 'NimBus', code: 'NIMBUS', connected: false, logo: 'NB' },
  { name: 'Pickrr', code: 'PICKRR', connected: false, logo: 'PK' },
];

const PAYMENT_GATEWAYS = [
  { name: 'Razorpay', connected: true, logo: 'RP' },
  { name: 'PayU', connected: false, logo: 'PU' },
  { name: 'Cashfree', connected: true, logo: 'CF' },
  { name: 'PhonePe PG', connected: false, logo: 'PP' },
];

const MARKETPLACES = [
  { name: 'Amazon India', connected: true, orders_synced: 1245, last_sync: '5 min ago' },
  { name: 'Flipkart', connected: true, orders_synced: 890, last_sync: '3 min ago' },
  { name: 'Meesho', connected: false, orders_synced: 0, last_sync: '-' },
  { name: 'Myntra', connected: false, orders_synced: 0, last_sync: '-' },
];

const ERP_SYSTEMS = [
  { name: 'Tally Prime', status: 'CONNECTED', last_sync: '10 min ago' },
  { name: 'Zoho Books', status: 'DISCONNECTED', last_sync: '-' },
  { name: 'SAP B1', status: 'ERROR', last_sync: '2 hours ago' },
];

export default function Integrations() {
  const [retrying, setRetrying] = useState<string | null>(null);
  const toast = useToast();

  const handleRetry = async (name: string) => {
    setRetrying(name);
    await new Promise((r) => setTimeout(r, 1500));
    toast.success(`${name} sync initiated`);
    setRetrying(null);
  };

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center gap-2">
        <Plug className="h-6 w-6 text-primary-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Integrations</h2>
          <p className="text-sm text-slate-500">Carrier, payment, and marketplace connections</p>
        </div>
      </div>

      <Card>
        <CardHeader>Carrier Integrations</CardHeader>
        <CardBody>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {CARRIERS.map((c) => (
              <div key={c.code} className={`p-4 rounded-lg border transition ${c.connected ? 'border-green-200 bg-green-50' : 'border-slate-200 bg-slate-50'}`}>
                <div className="flex items-center gap-3">
                  <div className={`h-10 w-10 rounded-lg flex items-center justify-center text-sm font-bold ${c.connected ? 'bg-green-200 text-green-800' : 'bg-slate-200 text-slate-600'}`}>
                    {c.logo}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-800">{c.name}</p>
                    <div className="flex items-center gap-1 mt-0.5">
                      {c.connected ? <CheckCircle className="h-3 w-3 text-green-600" /> : <XCircle className="h-3 w-3 text-slate-400" />}
                      <span className={`text-xs ${c.connected ? 'text-green-600' : 'text-slate-400'}`}>{c.connected ? 'Connected' : 'Not connected'}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>Payment Gateways</CardHeader>
        <CardBody>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {PAYMENT_GATEWAYS.map((pg) => (
              <div key={pg.name} className={`p-4 rounded-lg border ${pg.connected ? 'border-green-200 bg-green-50' : 'border-slate-200 bg-slate-50'}`}>
                <div className="flex items-center gap-3">
                  <div className={`h-10 w-10 rounded-lg flex items-center justify-center text-sm font-bold ${pg.connected ? 'bg-green-200 text-green-800' : 'bg-slate-200 text-slate-600'}`}>
                    {pg.logo}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-800">{pg.name}</p>
                    <span className={`text-xs ${pg.connected ? 'text-green-600' : 'text-slate-400'}`}>{pg.connected ? 'Active' : 'Inactive'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>Marketplace Connections</CardHeader>
        <CardBody>
          <div className="space-y-3">
            {MARKETPLACES.map((mp) => (
              <div key={mp.name} className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
                <div className="flex items-center gap-3">
                  <Badge variant={mp.connected ? 'success' : 'default'}>{mp.connected ? 'Connected' : 'Disconnected'}</Badge>
                  <span className="font-medium text-slate-800">{mp.name}</span>
                </div>
                <div className="flex items-center gap-4 text-sm text-slate-500">
                  <span>{mp.orders_synced > 0 ? `${mp.orders_synced} orders synced` : '-'}</span>
                  <span>Last: {mp.last_sync}</span>
                  {mp.connected && (
                    <Button variant="ghost" size="sm" icon={<RefreshCw className="h-3 w-3" />} loading={retrying === mp.name} onClick={() => handleRetry(mp.name)}>
                      Sync
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>ERP Sync</CardHeader>
        <CardBody>
          <div className="space-y-3">
            {ERP_SYSTEMS.map((erp) => (
              <div key={erp.name} className="flex items-center justify-between p-3 rounded-lg bg-slate-50">
                <div className="flex items-center gap-3">
                  <Badge variant={erp.status === 'CONNECTED' ? 'success' : erp.status === 'ERROR' ? 'error' : 'default'}>
                    {erp.status}
                  </Badge>
                  <span className="font-medium text-slate-800">{erp.name}</span>
                </div>
                <div className="flex items-center gap-4 text-sm text-slate-500">
                  <span>Last sync: {erp.last_sync}</span>
                  {erp.status === 'ERROR' && (
                    <Button variant="danger" size="sm" icon={<RefreshCw className="h-3 w-3" />} loading={retrying === erp.name} onClick={() => handleRetry(erp.name)}>
                      Retry
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
