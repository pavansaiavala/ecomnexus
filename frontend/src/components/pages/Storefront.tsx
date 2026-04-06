import { Globe, Smartphone, ExternalLink, Code } from 'lucide-react';
import { Card, CardHeader, CardBody } from '../ui/Card';
import Badge from '../ui/Badge';
import Button from '../ui/Button';

export default function Storefront() {
  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center gap-2">
        <Globe className="h-6 w-6 text-primary-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Storefront</h2>
          <p className="text-sm text-slate-500">Ecom Build - Your online store</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Globe className="h-5 w-5 text-blue-600" />
              WordPress Integration
            </div>
          </CardHeader>
          <CardBody>
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Your WordPress-powered storefront is connected to Nexus OMS. All orders placed on your website are automatically synced and processed through the order management pipeline.
              </p>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Status</span>
                  <Badge variant="success">Connected</Badge>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Platform</span>
                  <span className="font-medium">WordPress + WooCommerce</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Sync</span>
                  <Badge variant="success">Real-time</Badge>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Last Sync</span>
                  <span className="font-medium text-slate-700">2 minutes ago</span>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" icon={<ExternalLink className="h-4 w-4" />}>Visit Store</Button>
                <Button variant="secondary" size="sm" icon={<Code className="h-4 w-4" />}>API Settings</Button>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-purple-600" />
              Flutter Mobile App
            </div>
          </CardHeader>
          <CardBody>
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                The Ecom Build Flutter app provides a native mobile shopping experience for your customers on both iOS and Android. It connects directly to the Nexus API.
              </p>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">iOS App</span>
                  <Badge variant="info">Available</Badge>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Android App</span>
                  <Badge variant="info">Available</Badge>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Framework</span>
                  <span className="font-medium">Flutter</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Push Notifications</span>
                  <Badge variant="success">Enabled</Badge>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" icon={<Smartphone className="h-4 w-4" />}>App Settings</Button>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>Storefront Features</CardHeader>
        <CardBody>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { title: 'Product Catalog', desc: 'Auto-synced from Nexus product database', status: 'Active' },
              { title: 'Shopping Cart', desc: 'Persistent cart with guest checkout', status: 'Active' },
              { title: 'Payment Gateway', desc: 'Razorpay, PayU, Cashfree integration', status: 'Active' },
              { title: 'Order Tracking', desc: 'Real-time shipment tracking for customers', status: 'Active' },
              { title: 'Loyalty Points', desc: 'Earn and redeem points on purchases', status: 'Active' },
              { title: 'COD Verification', desc: 'OTP-based COD order verification', status: 'Active' },
            ].map((f) => (
              <div key={f.title} className="p-3 rounded-lg bg-slate-50">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-sm font-semibold text-slate-700">{f.title}</p>
                  <Badge variant="success" className="text-[10px]">{f.status}</Badge>
                </div>
                <p className="text-xs text-slate-500">{f.desc}</p>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
