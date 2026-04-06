import { useState, useEffect, useCallback } from 'react';
import { UserPlus, Shield, UserX } from 'lucide-react';
import api from '../../services/api';
import type { User, UserRole } from '../../types';
import { formatDate } from '../../lib/utils';
import DataTable, { type Column } from '../ui/DataTable';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Modal from '../ui/Modal';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';

const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: 'OWNER', label: 'Owner' },
  { value: 'SUPER_ADMIN', label: 'Super Admin' },
  { value: 'OPS_MANAGER', label: 'Ops Manager' },
  { value: 'WAREHOUSE_OPERATOR', label: 'Warehouse Operator' },
  { value: 'CSR', label: 'Customer Support' },
  { value: 'FINANCE_MANAGER', label: 'Finance Manager' },
  { value: 'MARKETING', label: 'Marketing' },
  { value: 'IT_ADMIN', label: 'IT Admin' },
  { value: 'READ_ONLY', label: 'Read Only' },
];

const getRoleVariant = (role: UserRole) => {
  if (role === 'OWNER' || role === 'SUPER_ADMIN') return 'error' as const;
  if (role === 'OPS_MANAGER' || role === 'IT_ADMIN') return 'warning' as const;
  if (role === 'FINANCE_MANAGER') return 'info' as const;
  return 'default' as const;
};

export default function UserManagement() {
  const [users, setUsers] = useState<User[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: '', first_name: '', last_name: '', role: 'CSR' as UserRole, password: '' });
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const { user: currentUser } = useAuth();
  const pageSize = 20;

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.users.getUsers({ page, page_size: pageSize });
      setUsers(res.results);
      setTotalCount(res.count);
    } catch {
      toast.error('Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [page, toast]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const handleInvite = async () => {
    if (!inviteForm.email || !inviteForm.password) { toast.warning('Email and password are required'); return; }
    setSaving(true);
    try {
      await api.users.createUser(inviteForm);
      toast.success('User created successfully');
      setInviteOpen(false);
      setInviteForm({ email: '', first_name: '', last_name: '', role: 'CSR', password: '' });
      fetchUsers();
    } catch {
      toast.error('Failed to create user');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (userId: number, newRole: string) => {
    try {
      await api.users.changeRole(userId, newRole);
      toast.success('Role updated');
      fetchUsers();
    } catch {
      toast.error('Failed to change role');
    }
  };

  const handleDeactivate = async (user: User) => {
    const ok = await toast.confirm(`Deactivate ${user.first_name} ${user.last_name}? They will lose access.`);
    if (!ok) return;
    try {
      await api.users.deactivateUser(user.id);
      toast.success('User deactivated');
      fetchUsers();
    } catch {
      toast.error('Failed to deactivate user');
    }
  };

  const columns: Column<User>[] = [
    {
      key: 'name',
      label: 'User',
      render: (r) => (
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-semibold text-sm">
            {r.first_name?.[0]}{r.last_name?.[0]}
          </div>
          <div>
            <p className="font-medium text-slate-800">{r.first_name} {r.last_name}</p>
            <p className="text-xs text-slate-500">{r.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Role',
      render: (r) => (
        <div className="flex items-center gap-2">
          <Badge variant={getRoleVariant(r.role)}>{r.role.replace(/_/g, ' ')}</Badge>
          {r.id !== currentUser?.id && (
            <Select
              options={ROLE_OPTIONS}
              value={r.role}
              onChange={(e) => handleRoleChange(r.id, e.target.value)}
              className="text-xs w-36"
            />
          )}
        </div>
      ),
    },
    { key: 'phone', label: 'Phone', render: (r) => r.phone ?? '-' },
    {
      key: 'is_active',
      label: 'Status',
      render: (r) => <Badge variant={r.is_active ? 'success' : 'error'}>{r.is_active ? 'Active' : 'Inactive'}</Badge>,
    },
    { key: 'created_at', label: 'Joined', render: (r) => formatDate(r.created_at) },
    {
      key: 'actions',
      label: '',
      render: (r) => r.id !== currentUser?.id && r.is_active ? (
        <Button variant="ghost" size="sm" icon={<UserX className="h-4 w-4 text-red-500" />} onClick={() => handleDeactivate(r)}>
          Deactivate
        </Button>
      ) : null,
    },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">User Management</h2>
          <p className="text-sm text-slate-500">{totalCount} team members</p>
        </div>
        <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setInviteOpen(true)}>Invite User</Button>
      </div>

      <DataTable
        columns={columns}
        data={users}
        totalCount={totalCount}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        loading={loading}
        keyExtractor={(r) => r.id}
        emptyMessage="No users found"
      />

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite New User"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={handleInvite}>Create User</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input label="First Name" value={inviteForm.first_name} onChange={(e) => setInviteForm({ ...inviteForm, first_name: e.target.value })} />
            <Input label="Last Name" value={inviteForm.last_name} onChange={(e) => setInviteForm({ ...inviteForm, last_name: e.target.value })} />
          </div>
          <Input label="Email" type="email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} />
          <Input label="Password" type="password" value={inviteForm.password} onChange={(e) => setInviteForm({ ...inviteForm, password: e.target.value })} />
          <Select
            label="Role"
            options={ROLE_OPTIONS}
            value={inviteForm.role}
            onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value as UserRole })}
          />
        </div>
      </Modal>
    </div>
  );
}
