import { useState } from 'react';
import { Rocket, Building2, Receipt, Truck, Package, CheckCircle, ArrowRight, ArrowLeft } from 'lucide-react';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import { Card, CardBody } from '../ui/Card';
import { useToast } from '../../contexts/ToastContext';

const STEPS = [
  { title: 'Business Info', icon: Building2, description: 'Tell us about your business' },
  { title: 'Tax Setup', icon: Receipt, description: 'Configure GST and tax rules' },
  { title: 'Carrier Setup', icon: Truck, description: 'Connect your shipping carriers' },
  { title: 'First Product', icon: Package, description: 'Add your first product' },
];

const CARRIER_OPTIONS = [
  { name: 'Delhivery', code: 'DELHIVERY' },
  { name: 'BlueDart', code: 'BLUEDART' },
  { name: 'DTDC', code: 'DTDC' },
  { name: 'Ecom Express', code: 'ECOM' },
  { name: 'Shiprocket', code: 'SHIPROCKET' },
];

export default function Onboarding() {
  const [step, setStep] = useState(0);
  const [completed, setCompleted] = useState<boolean[]>([false, false, false, false]);
  const toast = useToast();

  const [businessForm, setBusinessForm] = useState({ name: '', gstin: '', address: '', city: '', state: '', pincode: '', phone: '' });
  const [taxForm, setTaxForm] = useState({ gst_enabled: 'yes', default_rate: '18' });
  const [selectedCarriers, setSelectedCarriers] = useState<string[]>([]);
  const [productForm, setProductForm] = useState({ name: '', sku: '', price: '', description: '' });

  const handleStepComplete = () => {
    const newCompleted = [...completed];
    newCompleted[step] = true;
    setCompleted(newCompleted);
    if (step < 3) {
      setStep(step + 1);
      toast.success(`${STEPS[step].title} saved!`);
    } else {
      toast.success('Onboarding complete! Welcome to Nexus.');
    }
  };

  const allDone = completed.every(Boolean);

  return (
    <div className="animate-fade-in max-w-2xl mx-auto space-y-6">
      <div className="text-center">
        <Rocket className="h-12 w-12 mx-auto text-primary-600 mb-3" />
        <h2 className="text-2xl font-bold text-slate-900">Welcome to Nexus</h2>
        <p className="text-sm text-slate-500 mt-1">Let's get your store set up in a few steps</p>
      </div>

      <div className="flex items-center justify-between">
        {STEPS.map((s, i) => {
          const StepIcon = s.icon;
          return (
            <div key={i} className="flex items-center">
              <button
                onClick={() => setStep(i)}
                className={`flex flex-col items-center gap-1 transition ${step === i ? 'text-primary-600' : completed[i] ? 'text-green-600' : 'text-slate-400'}`}
              >
                <div className={`h-10 w-10 rounded-full flex items-center justify-center border-2 transition ${
                  step === i ? 'border-primary-600 bg-primary-50' : completed[i] ? 'border-green-500 bg-green-50' : 'border-slate-200'
                }`}>
                  {completed[i] ? <CheckCircle className="h-5 w-5" /> : <StepIcon className="h-5 w-5" />}
                </div>
                <span className="text-xs font-medium hidden md:block">{s.title}</span>
              </button>
              {i < 3 && <div className={`w-12 md:w-20 h-0.5 mx-1 ${completed[i] ? 'bg-green-400' : 'bg-slate-200'}`} />}
            </div>
          );
        })}
      </div>

      <Card>
        <CardBody>
          <h3 className="text-lg font-semibold text-slate-800 mb-1">{STEPS[step].title}</h3>
          <p className="text-sm text-slate-500 mb-6">{STEPS[step].description}</p>

          {step === 0 && (
            <div className="space-y-4">
              <Input label="Business Name" value={businessForm.name} onChange={(e) => setBusinessForm({ ...businessForm, name: e.target.value })} placeholder="Your Company Pvt Ltd" />
              <Input label="GSTIN" value={businessForm.gstin} onChange={(e) => setBusinessForm({ ...businessForm, gstin: e.target.value })} placeholder="22AAAAA0000A1Z5" />
              <Input label="Business Address" value={businessForm.address} onChange={(e) => setBusinessForm({ ...businessForm, address: e.target.value })} />
              <div className="grid grid-cols-3 gap-4">
                <Input label="City" value={businessForm.city} onChange={(e) => setBusinessForm({ ...businessForm, city: e.target.value })} />
                <Input label="State" value={businessForm.state} onChange={(e) => setBusinessForm({ ...businessForm, state: e.target.value })} />
                <Input label="Pincode" value={businessForm.pincode} onChange={(e) => setBusinessForm({ ...businessForm, pincode: e.target.value })} />
              </div>
              <Input label="Phone" value={businessForm.phone} onChange={(e) => setBusinessForm({ ...businessForm, phone: e.target.value })} />
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <Select
                label="GST Enabled"
                options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]}
                value={taxForm.gst_enabled}
                onChange={(e) => setTaxForm({ ...taxForm, gst_enabled: e.target.value })}
              />
              <Select
                label="Default Tax Rate"
                options={[
                  { value: '0', label: '0% (Exempt)' },
                  { value: '5', label: '5% GST' },
                  { value: '12', label: '12% GST' },
                  { value: '18', label: '18% GST' },
                  { value: '28', label: '28% GST' },
                ]}
                value={taxForm.default_rate}
                onChange={(e) => setTaxForm({ ...taxForm, default_rate: e.target.value })}
              />
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              {CARRIER_OPTIONS.map((c) => (
                <label key={c.code} className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={selectedCarriers.includes(c.code)}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedCarriers([...selectedCarriers, c.code]);
                      else setSelectedCarriers(selectedCarriers.filter((x) => x !== c.code));
                    }}
                    className="rounded border-slate-300"
                  />
                  <span className="text-sm font-medium text-slate-700">{c.name}</span>
                </label>
              ))}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <Input label="Product Name" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} placeholder="My First Product" />
              <Input label="SKU" value={productForm.sku} onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })} placeholder="SKU-001" />
              <Input label="Price (INR)" type="number" value={productForm.price} onChange={(e) => setProductForm({ ...productForm, price: e.target.value })} placeholder="999" />
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Description</label>
                <textarea
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  rows={3}
                  value={productForm.description}
                  onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mt-8">
            <Button variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)} icon={<ArrowLeft className="h-4 w-4" />}>
              Back
            </Button>
            <Button onClick={handleStepComplete} icon={step === 3 ? <CheckCircle className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}>
              {step === 3 ? 'Complete Setup' : 'Save & Continue'}
            </Button>
          </div>
        </CardBody>
      </Card>

      {allDone && (
        <div className="text-center p-8 card bg-green-50 border border-green-200">
          <CheckCircle className="h-12 w-12 mx-auto text-green-600 mb-3" />
          <h3 className="text-lg font-bold text-green-800">All Set!</h3>
          <p className="text-sm text-green-600 mt-1">Your store is ready. Head to the Dashboard to start managing orders.</p>
        </div>
      )}
    </div>
  );
}
