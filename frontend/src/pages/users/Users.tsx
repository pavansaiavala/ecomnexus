import React, { useState, useEffect, useCallback } from 'react';
import {
  Users, Plus, Search, Edit2, Trash2, X, Check, AlertCircle,
  RefreshCw, Shield, UserCheck, UserX, Key, Lock, Loader2
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

const ROLES = [
  { value: 'OWNER', label: 'Owner', color: 'var(--red)', desc: 'Full system access - Business owner' },
  { value: 'SUPER_ADMIN', label: 'Super Admin', color: 'var(--purple)', desc: 'Full system access - IT Admin' },
  { value: 'OPS_MANAGER', label: 'Ops Manager', color: 'var(--blue)', desc: 'Orders, inventory, fulfillment management' },
  { value: 'WAREHOUSE_OPERATOR', label: 'Warehouse Operator', color: 'var(--green)', desc: 'Pick, pack, ship operations' },
  { value: 'CSR', label: 'Customer Service', color: 'var(--teal)', desc: 'Customer support & service' },
  { value: 'FINANCE_MANAGER', label: 'Finance Manager', color: 'var(--purple)', desc: 'Payments, invoices, reconciliation' },
  { value: 'MARKETING', label: 'Marketing', color: 'var(--pink)', desc: 'Campaigns, loyalty, engagement' },
  { value: 'IT_ADMIN', label: 'IT Admin', color: 'var(--slate)', desc: 'API keys, webhooks, settings' },
  { value: 'READ_ONLY', label: 'Read Only', color: 'var(--gray)', desc: 'View-only access to all data' },
];

const getRoleMeta = (role: string) => ROLES.find(r => r.value === role) || { value: role, label: role, color: 'var(--text-muted)', desc: '' };

const cardStyle = { 
  background: 'var(--card-bg)', border: '1px solid var(--card-border)', 
  borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)' 
};

const btnPrimary = {
  display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px',
  background: 'var(--grad-sun-veggie)', color: '#fff', border: 'none', borderRadius: '8px',
  fontSize: '13px', fontWeight: 600, cursor: 'pointer'
};

const btnSecondary = {
  display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
  background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '8px',
  fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer'
};

export default function UserManagement() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [showModal, setShowModal] = useState(false);
  const [editUser, setEditUser] = useState<any>(null);
  const [form, setForm] = useState({ email: '', password: '', first_name: '', last_name: '', role: 'OPS_MANAGER' });
  const [saving, setSaving] = useState(false);
  const [resetPass, setResetPass] = useState<{ user: any; newPassword: string } | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<any>(null);
  const { success, error: toastError } = useToast();

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.users.getUsers();
      setUsers(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
    } catch (e: any) {
      toastError(e.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const openAdd = () => {
    setEditUser(null);
    setForm({ email: '', password: '', first_name: '', last_name: '', role: 'OPS_MANAGER' });
    setShowModal(true);
  };

  const openEdit = (u: any) => {
    setEditUser(u);
    setForm({ 
      email: u.email, 
      password: '', 
      first_name: u.first_name || '', 
      last_name: u.last_name || '', 
      role: u.role 
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.email) { toastError('Email is required'); return; }
    if (!editUser && !form.password) { toastError('Password is required for new users'); return; }
    setSaving(true);
    try {
      if (editUser) {
        await api.users.updateUser(editUser.id, { 
          first_name: form.first_name, 
          last_name: form.last_name, 
          role: form.role as any,
          email: form.email !== editUser.email ? form.email : undefined,
        });
        success('User updated successfully');
      } else {
        await api.users.createUser({ 
          email: form.email, 
          password: form.password, 
          first_name: form.first_name, 
          last_name: form.last_name, 
          role: form.role as any 
        });
        success(`User "${form.email}" created`);
      }
      setShowModal(false);
      fetchUsers();
    } catch (e: any) {
      toastError(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: any) => {
    try {
      if (u.isActive) {
        await api.users.deactivateUser(u.id);
        success(`${u.email} deactivated`);
      } else {
        await api.users.activateUser(u.id);
        success(`${u.email} activated`);
      }
      fetchUsers();
    } catch (e: any) {
      toastError(e.message);
    }
  };

  const handleResetPassword = async () => {
    if (!resetPass || !resetPass.newPassword) return;
    try {
      await api.users.resetPassword(resetPass.user.id, resetPass.newPassword);
      success('Password reset successfully');
      setResetPass(null);
    } catch (e: any) {
      toastError(e.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirm) return;
    try {
      await api.users.deleteUser(deleteConfirm.id);
      success(`User deleted`);
      setDeleteConfirm(null);
      fetchUsers();
    } catch (e: any) {
      toastError(e.message);
      setDeleteConfirm(null);
    }
  };

  const filteredUsers = users.filter(u => {
    const q = search.toLowerCase();
    const matchSearch = !search ||
      u.email.toLowerCase().includes(q) ||
      (u.first_name || '').toLowerCase().includes(q) ||
      (u.last_name || '').toLowerCase().includes(q);
    const matchRole = roleFilter === 'ALL' || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  const roleGroups: Record<string, number> = {};
  users.forEach(u => { roleGroups[u.role] = (roleGroups[u.role] || 0) + 1; });
  const activeCount = users.filter(u => u.isActive).length;

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)' }}>User Management</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>{users.length} users · {activeCount} active · {Object.keys(roleGroups).length} roles</p>
        </div>
        <button onClick={openAdd} style={btnPrimary}>
          <Plus size={16} /> Invite User
        </button>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px' }}>
        {[
          { label: 'Total Users', value: users.length, icon: Users },
          { label: 'Active', value: activeCount, icon: UserCheck },
          { label: 'Inactive', value: users.length - activeCount, icon: UserX },
          { label: 'Roles Used', value: Object.keys(roleGroups).length, icon: Shield },
        ].map((s, i) => (
          <div key={i} style={{ ...cardStyle, padding: '16px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(124,58,237,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <s.icon size={18} style={{ color: 'var(--purple)' }} />
              </div>
              <div>
                <p style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>{s.value}</p>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{s.label}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ ...cardStyle, padding: '12px 16px', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '300px' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Search by name or email..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }}
          />
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button 
            onClick={() => setRoleFilter('ALL')} 
            style={{
              padding: '8px 14px', borderRadius: '8px', fontSize: '12px', fontWeight: 600,
              background: roleFilter === 'ALL' ? 'var(--grad-sun-veggie)' : 'var(--cream2)',
              color: roleFilter === 'ALL' ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
            }}
          >All</button>
          {ROLES.slice(0, 6).map(r => (
            <button 
              key={r.value} 
              onClick={() => setRoleFilter(roleFilter === r.value ? 'ALL' : r.value)}
              style={{
                padding: '8px 14px', borderRadius: '8px', fontSize: '12px', fontWeight: 600,
                background: roleFilter === r.value ? r.color : 'var(--cream2)',
                color: roleFilter === r.value ? '#fff' : 'var(--text-secondary)', border: 'none', cursor: 'pointer'
              }}
            >{r.label}</button>
          ))}
        </div>
        <button onClick={fetchUsers} style={{ ...btnSecondary, marginLeft: 'auto' }}>
          <RefreshCw size={14} />
        </button>
      </div>

      {/* Users Table */}
      <div style={{ ...cardStyle, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '48px 0', color: 'var(--text-muted)' }}>
            <Loader2 size={24} className="animate-spin" style={{ color: 'var(--purple)' }} />
            <p style={{ fontSize: '14px' }}>Loading users...</p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '48px 0', color: 'var(--text-muted)' }}>
            <Users size={40} style={{ opacity: 0.3 }} />
            <p style={{ fontSize: '14px', fontWeight: 500 }}>No users found</p>
            <button onClick={openAdd} style={{ ...btnPrimary, marginTop: '8px' }}>
              <Plus size={14} /> Invite first user
            </button>
          </div>
        ) : (
          <table style={{ width: '100%', fontSize: '13px', borderCollapse: 'collapse' }}>
            <thead style={{ background: 'var(--cream2)' }}>
              <tr>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>User</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Role</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Last Login</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Joined</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map(u => {
                const roleMeta = getRoleMeta(u.role);
                const initials = ((u.first_name?.[0] || '') + (u.last_name?.[0] || u.email[0])).toUpperCase();
                return (
                  <tr key={u.id} style={{ borderBottom: '1px solid var(--cream2)' }}>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ 
                          width: '36px', height: '36px', borderRadius: '50%', 
                          background: u.isActive ? 'rgba(124,58,237,0.1)' : 'var(--cream2)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '13px', fontWeight: 700, color: u.isActive ? 'var(--purple)' : 'var(--text-muted)'
                        }}>{initials}</div>
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {u.first_name || u.last_name ? `${u.first_name || ''} ${u.last_name || ''}`.trim() : <span style={{ color: 'var(--text-muted)' }}>No name set</span>}
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ 
                        fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px',
                        background: `${roleMeta.color}15`, color: roleMeta.color, border: `1px solid ${roleMeta.color}30`
                      }}>{roleMeta.label}</span>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                      <span style={{ 
                        fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px',
                        background: u.isActive ? 'rgba(34,197,94,0.1)' : 'var(--cream2)', 
                        color: u.isActive ? 'var(--green)' : 'var(--text-muted)',
                        display: 'inline-flex', alignItems: 'center', gap: '4px'
                      }}>
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: u.isActive ? 'var(--green)' : 'var(--text-muted)' }} />
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : <span style={{ color: 'var(--cream3)' }}>Never</span>}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--text-muted)' }}>
                      {u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '4px', justifyContent: 'flex-end' }}>
                        <button onClick={() => openEdit(u)} style={{ padding: '6px', borderRadius: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }} title="Edit">
                          <Edit2 size={14} style={{ color: 'var(--text-muted)' }} />
                        </button>
                        <button onClick={() => setResetPass({ user: u, newPassword: '' })} style={{ padding: '6px', borderRadius: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }} title="Reset password">
                          <Key size={14} style={{ color: 'var(--text-muted)' }} />
                        </button>
                        <button onClick={() => handleToggleActive(u)} style={{ padding: '6px', borderRadius: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }} title={u.isActive ? 'Deactivate' : 'Activate'}>
                          {u.isActive ? <UserX size={14} style={{ color: 'var(--red)' }} /> : <UserCheck size={14} style={{ color: 'var(--green)' }} />}
                        </button>
                        <button onClick={() => setDeleteConfirm(u)} style={{ padding: '6px', borderRadius: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }} title="Delete">
                          <Trash2 size={14} style={{ color: 'var(--red)' }} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Role Permissions Matrix */}
      <div style={cardStyle}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--cream2)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Shield size={18} style={{ color: 'var(--purple)' }} />
          <h3 style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Role Permissions Overview</h3>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--cream2)' }}>
                <th style={{ padding: '10px 16px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)' }}>Role</th>
                {['Products', 'Inventory', 'Orders', 'Customers', 'Payments', 'Reports', 'Users', 'Settings'].map(perm => (
                  <th key={perm} style={{ padding: '10px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)' }}>{perm}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                { role: 'OWNER', perms: [true, true, true, true, true, true, true, true] },
                { role: 'SUPER_ADMIN', perms: [true, true, true, true, true, true, true, true] },
                { role: 'OPS_MANAGER', perms: [true, true, true, true, false, true, false, false] },
                { role: 'WAREHOUSE_OPERATOR', perms: [true, true, true, false, false, false, false, false] },
                { role: 'CSR', perms: [false, false, true, true, false, false, false, false] },
                { role: 'FINANCE_MANAGER', perms: [false, false, true, true, true, true, false, false] },
                { role: 'MARKETING', perms: [true, false, false, true, false, true, false, false] },
                { role: 'IT_ADMIN', perms: [false, false, false, false, false, false, true, true] },
              ].map(row => {
                const meta = getRoleMeta(row.role);
                return (
                  <tr key={row.role} style={{ borderBottom: '1px solid var(--cream2)' }}>
                    <td style={{ padding: '10px 16px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '20px', background: `${meta.color}15`, color: meta.color }}>{meta.label}</span>
                    </td>
                    {row.perms.map((has, i) => (
                      <td key={i} style={{ padding: '10px', textAlign: 'center' }}>
                        {has ? <Check size={14} style={{ color: 'var(--green)', margin: '0 auto' }} /> : <X size={14} style={{ color: 'var(--cream3)', margin: '0 auto' }} />}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 100 }}>
          <div role="dialog" aria-modal={true} style={{ background: 'var(--card-bg)', borderRadius: '16px', width: '100%', maxWidth: '480px', maxHeight: '90vh', overflow: 'auto' }}>
            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 700 }}>{editUser ? 'Edit User' : 'Invite New User'}</h2>
              <button onClick={() => setShowModal(false)} style={{ padding: '8px', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer' }}>
                <X size={20} style={{ color: 'var(--text-muted)' }} />
              </button>
            </div>
            <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>First Name</label>
                  <input value={form.first_name} onChange={e => setForm({ ...form, first_name: e.target.value })} placeholder="John" style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }} />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Last Name</label>
                  <input value={form.last_name} onChange={e => setForm({ ...form, last_name: e.target.value })} placeholder="Doe" style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Email *</label>
                <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="user@company.com" style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }} />
              </div>
              {!editUser && (
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '6px', display: 'block' }}>Password *</label>
                  <div style={{ position: 'relative' }}>
                    <Lock size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="Min. 6 characters" style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }} />
                  </div>
                </div>
              )}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, marginBottom: '10px', display: 'block' }}>Role *</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', maxHeight: '200px', overflow: 'auto' }}>
                  {ROLES.map(r => (
                    <label key={r.value} style={{ 
                      padding: '10px', borderRadius: '8px', border: `1px solid ${form.role === r.value ? r.color : 'var(--card-border)'}`,
                      background: form.role === r.value ? `${r.color}10` : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'flex-start', gap: '8px'
                    }}>
                      <input type="radio" name="role" checked={form.role === r.value} onChange={() => setForm({ ...form, role: r.value })} style={{ marginTop: '2px' }} />
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: 600 }}>{r.label}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{r.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ padding: '16px 24px', borderTop: '1px solid var(--cream2)', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button onClick={() => setShowModal(false)} style={{ ...btnSecondary }}>Cancel</button>
              <button onClick={handleSave} disabled={saving} style={{ ...btnPrimary, opacity: saving ? 0.7 : 1 }}>
                {saving ? <><Loader2 size={14} className="animate-spin" /> Saving...</> : <><Check size={14} /> {editUser ? 'Save Changes' : 'Create User'}</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetPass && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 100 }}>
          <div role="dialog" aria-modal={true} style={{ background: 'var(--card-bg)', borderRadius: '16px', width: '100%', maxWidth: '360px' }}>
            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--cream2)' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Reset Password</h3>
            </div>
            <div style={{ padding: '24px' }}>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>Set a new password for <strong>{resetPass.user.email}</strong></p>
              <div style={{ position: 'relative' }}>
                <Lock size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input 
                  type="password" 
                  value={resetPass.newPassword} 
                  onChange={e => setResetPass({ ...resetPass, newPassword: e.target.value })}
                  placeholder="New password (min. 6 characters)"
                  style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '13px' }}
                  autoFocus
                />
              </div>
            </div>
            <div style={{ padding: '16px 24px', borderTop: '1px solid var(--cream2)', display: 'flex', gap: '12px' }}>
              <button onClick={() => setResetPass(null)} style={{ ...btnSecondary, flex: 1 }}>Cancel</button>
              <button 
                onClick={handleResetPassword} 
                disabled={!resetPass.newPassword || resetPass.newPassword.length < 6}
                style={{ ...btnPrimary, flex: 1, opacity: (!resetPass.newPassword || resetPass.newPassword.length < 6) ? 0.5 : 1 }}
              >
                Reset Password
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 100 }}>
          <div role="dialog" aria-modal={true} style={{ background: 'var(--card-bg)', borderRadius: '16px', width: '100%', maxWidth: '360px', textAlign: 'center', padding: '24px' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <Trash2 size={24} style={{ color: 'var(--red)' }} />
            </div>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>Delete User?</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px' }}>
              <strong>{deleteConfirm.email}</strong> will be permanently removed. This action cannot be undone.
            </p>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button onClick={() => setDeleteConfirm(null)} style={{ ...btnSecondary, flex: 1 }}>Cancel</button>
              <button onClick={handleDelete} style={{ ...btnPrimary, flex: 1, background: 'var(--red)' }}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
