import { useState } from 'react';
import { Search, MapPin, Package, Clock, CheckCircle } from 'lucide-react';
import api from '../../services/api';
import type { Shipment } from '../../types';
import { formatDateTime } from '../../lib/utils';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Badge from '../ui/Badge';
import { Card, CardHeader, CardBody } from '../ui/Card';
import { useToast } from '../../contexts/ToastContext';

export default function TrackingPage() {
  const [query, setQuery] = useState('');
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const toast = useToast();

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setSearched(true);
    try {
      const res = await api.logistics.getShipments({ search: query.trim(), page_size: 1 });
      if (res.results.length > 0) {
        setShipment(res.results[0]);
      } else {
        setShipment(null);
      }
    } catch {
      toast.error('Failed to search. Please try again.');
      setShipment(null);
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = (status: string, isCurrent: boolean) => {
    if (status.includes('DELIVER')) return <CheckCircle className={`h-4 w-4 ${isCurrent ? 'text-green-600' : 'text-slate-400'}`} />;
    return <Clock className={`h-4 w-4 ${isCurrent ? 'text-primary-600' : 'text-slate-400'}`} />;
  };

  return (
    <div className="animate-fade-in space-y-6 max-w-2xl mx-auto">
      <div className="text-center">
        <Package className="h-12 w-12 mx-auto text-primary-600 mb-3" />
        <h2 className="text-2xl font-bold text-slate-900">Track Your Order</h2>
        <p className="text-sm text-slate-500 mt-1">Enter your AWB number or order number to track your shipment</p>
      </div>

      <Card>
        <CardBody>
          <form onSubmit={handleSearch} className="flex gap-3">
            <div className="flex-1">
              <Input
                placeholder="Enter AWB or Order Number..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                icon={<Search className="h-4 w-4" />}
              />
            </div>
            <Button type="submit" loading={loading}>Track</Button>
          </form>
        </CardBody>
      </Card>

      {searched && !loading && !shipment && (
        <Card>
          <CardBody className="text-center py-12">
            <Package className="h-12 w-12 mx-auto text-slate-300 mb-3" />
            <p className="text-sm text-slate-500">No shipment found for "{query}"</p>
            <p className="text-xs text-slate-400 mt-1">Please check the number and try again</p>
          </CardBody>
        </Card>
      )}

      {shipment && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between w-full">
              <span>Shipment Details</span>
              <Badge variant={shipment.status === 'DELIVERED' ? 'success' : shipment.status === 'IN_TRANSIT' ? 'info' : 'warning'}>
                {shipment.status.replace(/_/g, ' ')}
              </Badge>
            </div>
          </CardHeader>
          <CardBody>
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-slate-500">AWB Number</p>
                  <p className="font-mono font-semibold">{shipment.awb_number}</p>
                </div>
                <div>
                  <p className="text-slate-500">Order</p>
                  <p className="font-semibold">{shipment.order_number}</p>
                </div>
                <div>
                  <p className="text-slate-500">Carrier</p>
                  <p className="font-medium">{shipment.carrier.name}</p>
                </div>
                {shipment.estimated_delivery && (
                  <div>
                    <p className="text-slate-500">Expected Delivery</p>
                    <p className="font-medium">{formatDateTime(shipment.estimated_delivery)}</p>
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-sm font-semibold text-slate-700 mb-4">Tracking Timeline</h4>
                {shipment.tracking_events.length > 0 ? (
                  <div className="relative pl-8 space-y-6">
                    <div className="absolute left-3 top-2 bottom-2 w-0.5 bg-slate-200" />
                    {shipment.tracking_events.map((evt, i) => (
                      <div key={i} className="relative">
                        <div className={`absolute -left-5 top-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center ${
                          i === 0 ? 'bg-primary-600 border-primary-600' : 'bg-white border-slate-300'
                        }`}>
                          {i === 0 && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </div>
                        <div>
                          <p className={`text-sm font-medium ${i === 0 ? 'text-slate-900' : 'text-slate-600'}`}>{evt.status}</p>
                          <div className="flex items-center gap-3 mt-0.5">
                            <span className="text-xs text-slate-500">{formatDateTime(evt.timestamp)}</span>
                            {evt.location && (
                              <span className="text-xs text-slate-500 flex items-center gap-0.5">
                                <MapPin className="h-3 w-3" />{evt.location}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400 text-center py-4">No tracking updates yet</p>
                )}
              </div>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
