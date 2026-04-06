import { useState } from 'react';
import { User, Mail, Phone, Shield, Calendar } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatDate } from '../../lib/utils';
import { put } from '../../services/api';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Badge from '../ui/Badge';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ProfileModal({ open, onClose }: ProfileModalProps) {
  const { user } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ first_name: '', last_name: '', phone: '' });
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  const startEdit = () => {
    setForm({ first_name: user.first_name, last_name: user.last_name, phone: user.phone ?? '' });
    setEditing(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await put('/auth/me/', form);
      toast.success('Profile updated');
      setEditing(false);
    } catch {
      toast.error('Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="My Profile" size="sm">
      <div className="space-y-6">
        <div className="flex flex-col items-center">
          <div className="h-20 w-20 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 text-2xl font-bold">
            {user.first_name?.[0]}{user.last_name?.[0]}
          </div>
          <h3 className="mt-3 text-lg font-semibold text-slate-900">{user.first_name} {user.last_name}</h3>
          <Badge variant="info" className="mt-1">{user.role.replace(/_/g, ' ')}</Badge>
        </div>

        {!editing ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 text-sm">
              <Mail className="h-4 w-4 text-slate-400" />
              <span className="text-slate-700">{user.email}</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Phone className="h-4 w-4 text-slate-400" />
              <span className="text-slate-700">{user.phone ?? 'Not set'}</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Shield className="h-4 w-4 text-slate-400" />
              <span className="text-slate-700">{user.role.replace(/_/g, ' ')}</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Calendar className="h-4 w-4 text-slate-400" />
              <span className="text-slate-700">Joined {formatDate(user.created_at)}</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <User className="h-4 w-4 text-slate-400" />
              <Badge variant={user.is_active ? 'success' : 'error'}>{user.is_active ? 'Active' : 'Inactive'}</Badge>
            </div>
            <div className="pt-3 border-t border-slate-100">
              <Button variant="secondary" size="sm" onClick={startEdit} className="w-full">Edit Profile</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <Input label="First Name" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
            <Input label="Last Name" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditing(false)} className="flex-1">Cancel</Button>
              <Button size="sm" loading={saving} onClick={handleSave} className="flex-1">Save</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
