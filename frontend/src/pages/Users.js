import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import alert from '../utils/alert';
import { FiPlus, FiUserCheck, FiUserX, FiUsers, FiX, FiEdit2, FiLogIn, FiTrash2, FiAlertTriangle } from 'react-icons/fi';
import usePaginatedList from '../hooks/usePaginatedList';
import Pagination from '../components/Pagination';

const ACCENT = '#e8b931';
const PHONE_REGEX = /^\d{12}$/;
const ROLE_RANK = { super_admin: 4, admin: 3, reseller: 2, user: 1 };

const Users = () => {
  const { user: currentUser, impersonate } = useAuth();
  const navigate = useNavigate();
  const [resellers, setResellers] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [purgeTarget, setPurgeTarget] = useState(null);
  const [purgeConfirmText, setPurgeConfirmText] = useState('');
  const [purging, setPurging] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', password: '', role: 'user' });
  const [editForm, setEditForm] = useState({ name: '', phone: '', email: '', role: 'user', maxWhatsappAccounts: 1, whatsappProviderAccess: 'baileys', password: '' });

  const fetchUsers = useCallback(async (params) => {
    const res = await api.get('/users', { params });
    setResellers(res.data.resellers || []);
    return res.data;
  }, []);

  const {
    rows: users, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchUsers, { initialFilters: { role: '', tenantId: '', search: '' } });

  const createUser = async () => {
    if (!form.name || !form.phone || !form.password) {
      alert.error('Name, phone and password are required');
      return;
    }
    if (!PHONE_REGEX.test(form.phone)) {
      alert.error('Mobile number must be exactly 12 digits (country code + number), e.g. 919876543210');
      return;
    }
    try {
      await api.post('/users', form);
      alert.success('User created');
      setShowCreate(false);
      setForm({ name: '', phone: '', email: '', password: '', role: 'user' });
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to create');
    }
  };

  const toggleActive = async (id, isActive) => {
    try {
      await api.put(`/users/${id}`, { isActive: !isActive });
      alert.success(isActive ? 'User deactivated' : 'User activated');
      reload();
    } catch (err) {
      alert.error('Failed to update');
    }
  };

  const openEdit = (u) => {
    setEditUser(u);
    setEditForm({ name: u.name, phone: u.phone || '', email: u.email || '', role: u.role, maxWhatsappAccounts: u.maxWhatsappAccounts || 1, whatsappProviderAccess: u.whatsappProviderAccess || 'baileys', password: '' });
    setShowCreate(false);
  };

  const saveEdit = async () => {
    if (!editForm.name || !editForm.email) {
      alert.error('Name and email are required');
      return;
    }
    if (!PHONE_REGEX.test(editForm.phone)) {
      alert.error('Mobile number must be exactly 12 digits (country code + number), e.g. 919876543210');
      return;
    }
    try {
      const data = { name: editForm.name, phone: editForm.phone, email: editForm.email, role: editForm.role, maxWhatsappAccounts: parseInt(editForm.maxWhatsappAccounts) || 1, whatsappProviderAccess: editForm.whatsappProviderAccess };
      if (editForm.password) data.password = editForm.password;
      await api.put(`/users/${editUser.id}`, data);
      alert.success('User updated');
      setEditUser(null);
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to update');
    }
  };

  const purgeUser = async () => {
    if (!purgeTarget) return;
    setPurging(true);
    try {
      await api.delete(`/users/${purgeTarget.id}/purge`);
      alert.success(`${purgeTarget.name} and all their data were permanently deleted`);
      setPurgeTarget(null);
      setPurgeConfirmText('');
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to delete user');
    } finally {
      setPurging(false);
    }
  };

  const loginAsUser = async (u) => {
    if (!window.confirm(`Login as ${u.name}? You can return to your own account anytime.`)) return;
    try {
      const res = await api.post(`/users/${u.id}/impersonate`);
      impersonate(res.data.token, res.data.user, 'whatsapp');
      navigate('/dashboard');
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to login as user');
    }
  };

  const roleColors = {
    super_admin: '#7c3aed',
    admin: '#db2777',
    reseller: '#2563eb',
    user: '#059669',
  };
  const tenantName = (u) => {
    if (u.role !== 'user') return '-';
    return resellers.find((x) => x.id === u.tenantId)?.name || '-';
  };

  if (loading && users.length === 0) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div className="rp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>Users</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>{total} users</p>
        </div>
        <button onClick={() => setShowCreate(true)} style={styles.primaryBtn}>
          <FiPlus size={18} /> Add User
        </button>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          value={filters.search}
          onChange={e => setFilters({ ...filters, search: e.target.value })}
          placeholder="Search name, phone or email"
          style={{ ...styles.input, maxWidth: 260 }}
        />
        <select value={filters.role} onChange={e => setFilters({ ...filters, role: e.target.value })} style={{ ...styles.input, maxWidth: 180 }}>
          <option value="">All Roles</option>
          <option value="user">User</option>
          <option value="reseller">Reseller</option>
          <option value="admin">Admin</option>
          <option value="super_admin">Super Admin</option>
        </select>
        {resellers.length > 0 && (
          <select value={filters.tenantId} onChange={e => setFilters({ ...filters, tenantId: e.target.value })} style={{ ...styles.input, maxWidth: 220 }}>
            <option value="">All Resellers</option>
            {resellers.map(r => (
              <option key={r.id} value={r.tenantId}>{r.name}</option>
            ))}
          </select>
        )}
        {(filters.role || filters.tenantId || filters.search) && (
          <button onClick={resetFilters} style={styles.secondaryBtn}>Clear Filters</button>
        )}
      </div>

      {showCreate && (
        <div className="rp-modal-overlay" style={styles.modalOverlay} onClick={() => setShowCreate(false)}>
          <div className="rp-modal" style={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#111827' }}>Add User</h3>
              <button onClick={() => setShowCreate(false)} style={{ ...styles.iconBtn, padding: 6, borderRadius: 8, background: '#f3f4f6' }}><FiX size={18} /></button>
            </div>

            <div style={styles.modalBody}>
              <div className="rp-form-grid" style={styles.modalGrid}>
                <div style={styles.field}>
                  <label style={styles.label}>Name *</label>
                  <input autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={styles.input} placeholder="Full name" />
                </div>
                <div style={styles.field}>
                  <label style={styles.label}>Phone * (12 digits)</label>
                  <input autoComplete="off" inputMode="numeric" maxLength={12} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 12) })} style={styles.input} placeholder="919876543210" />
                </div>
                <div style={styles.field}>
                  <label style={styles.label}>Email</label>
                  <input type="email" autoComplete="off" name="new-user-email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} style={styles.input} placeholder="user@example.com" />
                </div>
                <div style={styles.field}>
                  <label style={styles.label}>Password *</label>
                  <input type="password" autoComplete="new-password" name="new-user-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} style={styles.input} placeholder="Min 6 characters" />
                </div>
                {['super_admin', 'admin'].includes(currentUser?.role) && (
                  <div style={styles.field}>
                    <label style={styles.label}>Role</label>
                    <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} style={styles.input}>
                      <option value="user">User</option>
                      <option value="reseller">Reseller</option>
                      <option value="admin">Admin</option>
                      <option value="super_admin">Super Admin</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div style={styles.modalFooter}>
              <button onClick={() => setShowCreate(false)} style={styles.secondaryBtn}>Cancel</button>
              <button onClick={createUser} style={styles.primaryBtn}>Create User</button>
            </div>
          </div>
        </div>
      )}

      {editUser && (
        <div className="rp-modal-overlay" style={styles.modalOverlay} onClick={() => setEditUser(null)}>
          <div className="rp-modal" style={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#111827' }}>Edit User</h3>
                <p style={{ margin: '4px 0 0', fontSize: 15, color: '#6b7280' }}>{editUser.name} &middot; {editUser.phone}</p>
              </div>
              <button onClick={() => setEditUser(null)} style={{ ...styles.iconBtn, padding: 6, borderRadius: 8, background: '#f3f4f6' }}><FiX size={18} /></button>
            </div>

            <div style={styles.modalBody}>
              <div className="rp-form-grid" style={styles.modalGrid}>
                <div style={styles.field}>
                  <label style={styles.label}>Name *</label>
                  <input autoComplete="off" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} style={styles.input} />
                </div>
                <div style={styles.field}>
                  <label style={styles.label}>Phone * (12 digits)</label>
                  <input autoComplete="off" inputMode="numeric" maxLength={12} value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value.replace(/\D/g, '').slice(0, 12) })} style={styles.input} />
                </div>
                <div style={styles.field}>
                  <label style={styles.label}>Email</label>
                  <input type="email" autoComplete="off" name="edit-user-email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} style={styles.input} />
                </div>
                <div style={styles.field}>
                  <label style={styles.label}>New Password</label>
                  <input type="password" autoComplete="new-password" name="edit-user-password" value={editForm.password} onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} style={styles.input} placeholder="Leave blank to keep current" />
                </div>
                {['super_admin', 'admin'].includes(currentUser?.role) && (
                  <div style={styles.field}>
                    <label style={styles.label}>Role</label>
                    <select value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value })} style={styles.input}>
                      <option value="user">User</option>
                      <option value="reseller">Reseller</option>
                      <option value="admin">Admin</option>
                      <option value="super_admin">Super Admin</option>
                    </select>
                  </div>
                )}
                <div style={styles.field}>
                  <label style={styles.label}>Max WhatsApp Accounts</label>
                  <input type="number" min="1" value={editForm.maxWhatsappAccounts} onChange={(e) => setEditForm({ ...editForm, maxWhatsappAccounts: e.target.value })} style={styles.input} />
                </div>
                <div style={styles.field}>
                  <label style={styles.label}>WhatsApp Provider Access</label>
                  <select value={editForm.whatsappProviderAccess} onChange={(e) => setEditForm({ ...editForm, whatsappProviderAccess: e.target.value })} style={styles.input}>
                    <option value="baileys">Baileys (QR scan) only</option>
                    <option value="official">Official WhatsApp (Cloud API) only</option>
                    <option value="both">Both</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 0 0', borderTop: '1px solid #f3f4f6', marginTop: 8 }}>
                <span style={{ fontSize: 14, color: '#9ca3af' }}>Status:</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: editUser.isActive ? '#22c55e' : '#ef4444' }}>{editUser.isActive ? 'Active' : 'Inactive'}</span>
                <span style={{ fontSize: 14, color: '#9ca3af', marginLeft: 12 }}>Created:</span>
                <span style={{ fontSize: 14, color: '#6b7280' }}>{new Date(editUser.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
              </div>
            </div>

            <div style={styles.modalFooter}>
              <button onClick={() => setEditUser(null)} style={styles.secondaryBtn}>Cancel</button>
              <button onClick={saveEdit} style={styles.primaryBtn}>Save Changes</button>
            </div>
          </div>
        </div>
      )}

      {purgeTarget && (
        <div className="rp-modal-overlay" style={styles.modalOverlay} onClick={() => !purging && setPurgeTarget(null)}>
          <div className="rp-modal" style={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <FiAlertTriangle size={20} color="#ef4444" />
                <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#111827' }}>Delete User Permanently</h3>
              </div>
              <button onClick={() => !purging && setPurgeTarget(null)} style={{ ...styles.iconBtn, padding: 6, borderRadius: 8, background: '#f3f4f6' }}><FiX size={18} /></button>
            </div>
            <div style={styles.modalBody}>
              <p style={{ margin: '0 0 12px', fontSize: 15, color: '#374151', lineHeight: 1.5 }}>
                This permanently deletes <strong>{purgeTarget.name}</strong> ({purgeTarget.phone}) and every bit of data
                they own across WhatsApp, SMS and BulkMail — accounts, chats, campaigns, templates, wallet and
                transaction history. This cannot be undone. If they have sub-users, this will fail; remove those first.
              </p>
              <label style={styles.label}>Type their phone number ({purgeTarget.phone}) to confirm</label>
              <input
                autoComplete="off"
                value={purgeConfirmText}
                onChange={(e) => setPurgeConfirmText(e.target.value)}
                style={styles.input}
                placeholder={purgeTarget.phone}
              />
            </div>
            <div style={styles.modalFooter}>
              <button onClick={() => setPurgeTarget(null)} style={styles.secondaryBtn} disabled={purging}>Cancel</button>
              <button
                onClick={purgeUser}
                disabled={purging || purgeConfirmText !== purgeTarget.phone}
                style={{
                  ...styles.primaryBtn,
                  background: '#ef4444', color: 'white', boxShadow: 'none',
                  opacity: (purging || purgeConfirmText !== purgeTarget.phone) ? 0.5 : 1,
                  cursor: (purging || purgeConfirmText !== purgeTarget.phone) ? 'not-allowed' : 'pointer',
                }}
              >
                {purging ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="rp-table-wrap" style={styles.tableWrapper}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Name</th>
              <th style={styles.th}>Phone</th>
              <th style={styles.th}>Email</th>
              <th style={styles.th}>Role</th>
              <th style={styles.th}>Reseller</th>
              <th style={styles.th}>WA Limit</th>
              <th style={styles.th}>WA Provider</th>
              <th style={styles.th}>Status</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} style={styles.tr}>
                <td style={styles.td}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={styles.avatar}>{u.name[0].toUpperCase()}</div>
                    <span style={{ fontWeight: 500, color: '#111827' }}>{u.name}</span>
                  </div>
                </td>
                <td style={{ ...styles.td, color: '#6b7280' }}>{u.phone || '-'}</td>
                <td style={{ ...styles.td, color: '#6b7280' }}>{u.email || '-'}</td>
                <td style={styles.td}>
                  <span style={{
                    padding: '3px 10px', borderRadius: 12, fontSize: 14, fontWeight: 600,
                    background: (roleColors[u.role] || '#6b7280') + '15',
                    color: roleColors[u.role] || '#6b7280',
                  }}>
                    {u.role?.replace('_', ' ')}
                  </span>
                </td>
                <td style={{ ...styles.td, color: '#6b7280' }}>{tenantName(u)}</td>
                <td style={{ ...styles.td, color: '#6b7280', textAlign: 'center' }}>{u.maxWhatsappAccounts || 1}</td>
                <td style={{ ...styles.td, color: '#6b7280', textAlign: 'center', textTransform: 'capitalize' }}>{u.whatsappProviderAccess || 'baileys'}</td>
                <td style={styles.td}>
                  <span style={{
                    padding: '3px 10px', borderRadius: 12, fontSize: 14, fontWeight: 600,
                    background: u.isActive ? '#22c55e20' : '#ef444420',
                    color: u.isActive ? '#22c55e' : '#ef4444',
                  }}>
                    {u.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td style={styles.td}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {u.id !== currentUser?.id && (
                      <>
                        <button onClick={() => openEdit(u)} style={styles.actionBtn} title="Edit">
                          <FiEdit2 size={14} color="#2563eb" />
                        </button>
                        <button onClick={() => toggleActive(u.id, u.isActive)} style={styles.actionBtn} title={u.isActive ? 'Deactivate' : 'Activate'}>
                          {u.isActive ? <FiUserX size={14} color="#ef4444" /> : <FiUserCheck size={14} color="#22c55e" />}
                        </button>
                        {u.isActive && (ROLE_RANK[u.role] || 0) < (ROLE_RANK[currentUser?.role] || 0) && (
                          <button onClick={() => loginAsUser(u)} style={styles.actionBtn} title="Login as this user">
                            <FiLogIn size={14} color="#e8b931" />
                          </button>
                        )}
                        {['super_admin', 'admin'].includes(currentUser?.role) && (ROLE_RANK[u.role] || 0) < (ROLE_RANK[currentUser?.role] || 0) && (
                          <button onClick={() => { setPurgeTarget(u); setPurgeConfirmText(''); }} style={styles.actionBtn} title="Delete user and all data permanently">
                            <FiTrash2 size={14} color="#ef4444" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {users.length === 0 && !loading && (
          <div style={{ padding: 60, textAlign: 'center', color: '#9ca3af' }}>
            <FiUsers size={36} style={{ opacity: 0.3, marginBottom: 8 }} />
            <p style={{ margin: 0, fontWeight: 500, color: '#6b7280' }}>No users found</p>
          </div>
        )}
      </div>

      <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} accent={ACCENT} />
    </div>
  );
};

const styles = {
  primaryBtn: {
    display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px',
    background: '#e8b931', color: '#111827', border: 'none', borderRadius: 10,
    fontWeight: 600, cursor: 'pointer', fontSize: 16, boxShadow: '0 2px 8px rgba(232,185,49,0.25)',
  },
  secondaryBtn: {
    padding: '10px 20px', background: '#f3f4f6', color: '#374151',
    border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16,
  },
  iconBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 4 },
  field: { marginBottom: 0 },
  label: { display: 'block', marginBottom: 6, fontWeight: 500, color: '#374151', fontSize: 15 },
  input: {
    width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb',
    borderRadius: 10, fontSize: 16, outline: 'none', boxSizing: 'border-box', background: '#f9fafb',
  },
  tableWrapper: {
    background: 'white', borderRadius: 14, overflow: 'auto',
    boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb',
  },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: {
    textAlign: 'left', padding: '12px 16px', borderBottom: '2px solid #f3f4f6',
    fontSize: 13, fontWeight: 600, color: '#9ca3af', background: '#f9fafb',
    textTransform: 'uppercase', letterSpacing: 0.5,
  },
  tr: { borderBottom: '1px solid #f3f4f6' },
  td: { padding: '12px 16px', fontSize: 16 },
  avatar: {
    width: 32, height: 32, borderRadius: '50%', background: '#374151',
    color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: 600, fontSize: 16, flexShrink: 0,
  },
  actionBtn: {
    background: '#f9fafb', border: '1px solid #e5e7eb', cursor: 'pointer', padding: '6px 8px', borderRadius: 8,
  },
  modalOverlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
    backdropFilter: 'blur(4px)',
  },
  modal: {
    background: 'white', borderRadius: 16, width: '100%', maxWidth: 520,
    boxShadow: '0 20px 60px rgba(0,0,0,0.15)', overflow: 'hidden',
    animation: 'fadeIn 0.2s ease',
  },
  modalHeader: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
    padding: '20px 24px', borderBottom: '1px solid #f3f4f6',
  },
  modalBody: {
    padding: '20px 24px',
  },
  modalGrid: {
    display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16,
  },
  modalFooter: {
    display: 'flex', justifyContent: 'flex-end', gap: 12,
    padding: '16px 24px', borderTop: '1px solid #f3f4f6', background: '#f9fafb',
  },
};

export default Users;
