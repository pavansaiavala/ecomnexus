import { useState, useEffect, useCallback } from 'react';
import { Settings as SettingsIcon, Save } from 'lucide-react';
import api from '../../services/api';
import type { TenantSetting } from '../../types';
import Button from '../ui/Button';
import Input from '../ui/Input';
import { useToast } from '../../contexts/ToastContext';

const CATEGORIES = [
  'Organisation',
  'Tax Engine',
  'Logistics Rules',
  'Order Settings',
  'SLA Rules',
  'Notifications',
  'Payment Settings',
  'Plugins',
  'AI Settings',
] as const;

export default function Settings() {
  const [tab, setTab] = useState<string>(CATEGORIES[0]);
  const [settings, setSettings] = useState<TenantSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [editedValues, setEditedValues] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState<number | null>(null);
  const toast = useToast();

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.settings.getTenantSettings({ page_size: 200 });
      setSettings(res.results);
    } catch {
      toast.error('Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchSettings(); }, [fetchSettings]);

  const filteredSettings = settings.filter((s) => s.category === tab);

  const handleSave = async (setting: TenantSetting) => {
    const newValue = editedValues[setting.id];
    if (newValue === undefined || newValue === setting.value) return;
    setSaving(setting.id);
    try {
      await api.settings.updateSetting(setting.id, { value: newValue });
      toast.success(`"${setting.key}" updated`);
      setEditedValues((prev) => { const n = { ...prev }; delete n[setting.id]; return n; });
      fetchSettings();
    } catch {
      toast.error('Failed to update setting');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center gap-2">
        <SettingsIcon className="h-6 w-6 text-primary-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Settings</h2>
          <p className="text-sm text-slate-500">Configure your tenant settings</p>
        </div>
      </div>

      <div className="flex gap-6">
        <div className="w-48 shrink-0">
          <nav className="space-y-0.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setTab(cat)}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition ${
                  tab === cat ? 'bg-primary-50 text-primary-700' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </nav>
        </div>

        <div className="flex-1">
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-16 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredSettings.length === 0 ? (
            <div className="card p-12 text-center text-slate-400">
              <p className="text-sm">No settings configured for {tab}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredSettings.map((setting) => {
                const currentValue = editedValues[setting.id] ?? setting.value;
                const isDirty = editedValues[setting.id] !== undefined && editedValues[setting.id] !== setting.value;
                return (
                  <div key={setting.id} className="card p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-slate-700">{setting.key}</p>
                        {setting.description && <p className="text-xs text-slate-500 mt-0.5">{setting.description}</p>}
                        <div className="mt-2">
                          <Input
                            value={currentValue}
                            onChange={(e) => setEditedValues((prev) => ({ ...prev, [setting.id]: e.target.value }))}
                          />
                        </div>
                      </div>
                      <Button
                        variant={isDirty ? 'primary' : 'secondary'}
                        size="sm"
                        icon={<Save className="h-4 w-4" />}
                        loading={saving === setting.id}
                        disabled={!isDirty}
                        onClick={() => handleSave(setting)}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
