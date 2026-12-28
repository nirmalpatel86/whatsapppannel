import { useState, useCallback } from 'react';
import api from '../services/api';
import alert from '../utils/alert';
import { FiSmartphone, FiMessageSquare, FiMail, FiUserCheck } from 'react-icons/fi';
import usePaginatedList from '../hooks/usePaginatedList';
import Pagination from '../components/Pagination';

const ACCENT = '#e8b931';

const PORTALS = [
  { key: 'whatsapp', label: 'WhatsApp', icon: FiSmartphone, unit: '₹/msg' },
  { key: 'sms', label: 'SMS', icon: FiMessageSquare, unit: '₹/SMS' },
  { key: 'bulkmail', label: 'BulkMail', icon: FiMail, unit: '₹/email' },
];

const UserAccess = () => {
  const [rateInputs, setRateInputs] = useState({}); // `${userId}:${portal}` -> string
  const [savingKey, setSavingKey] = useState(null);

  const fetchUsers = useCallback(async (params) => {
    const res = await api.get('/core-admin/users', { params });
    const inputs = {};
    (res.data.rows || []).forEach(u => {
      PORTALS.forEach(p => {
        inputs[`${u.id}:${p.key}`] = u.rates[p.key] != null ? String(u.rates[p.key]) : '';
      });
    });
    setRateInputs(inputs);
    return res.data;
  }, []);

  const {
    rows: users, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchUsers, { initialFilters: { search: '' } });

  const toggleAccess = async (targetUser, portal) => {
    const nextActive = !targetUser.access[portal];
    try {
      await api.post(`/core-admin/users/${targetUser.id}/access`, { portal, isActive: nextActive });
      alert.success(`${nextActive ? 'Granted' : 'Revoked'} ${portal} access for ${targetUser.name}`);
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to update access');
    }
  };

  const saveRate = async (targetUser, portal) => {
    const key = `${targetUser.id}:${portal}`;
    const raw = rateInputs[key];
    setSavingKey(key);
    try {
      await api.post(`/core-admin/users/${targetUser.id}/rate`, {
        portal,
        rate: raw === '' ? null : raw,
      });
      alert.success(raw === '' ? `Cleared custom ${portal} rate — back to default pricing` : `Set ${portal} rate for ${targetUser.name}`);
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to update rate');
    } finally {
      setSavingKey(null);
    }
  };

  if (loading && users.length === 0) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>Portal Access</h2>
        <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>
          {total} users &middot; Grant or revoke which portals each person can switch into, and set a custom deduction
          rate per portal — leave a rate blank to use the platform's default pricing.
        </p>
      </div>

      <div className="rp-search" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          value={filters.search}
          onChange={e => setFilters({ ...filters, search: e.target.value })}
          placeholder="Search name, phone or email"
          style={{ padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 10, fontSize: 16, outline: 'none', background: '#f9fafb', maxWidth: 260, width: '100%', boxSizing: 'border-box' }}
        />
        {filters.search && (
          <button onClick={resetFilters} style={{ padding: '10px 20px', background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16 }}>Clear Filters</button>
        )}
      </div>

      <div className="rp-table-wrap" style={styles.card}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>User</th>
              <th style={styles.th}>Balance</th>
              {PORTALS.map(p => (
                <th key={p.key} style={styles.th}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <p.icon size={14} /> {p.label}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id}>
                <td style={styles.td}>
                  <div style={{ fontWeight: 600, color: '#111827' }}>{u.name}</div>
                  <div style={{ fontSize: 13, color: '#9ca3af' }}>{u.phone} · {u.role}</div>
                </td>
                <td style={styles.td}>
                  <span style={{ fontWeight: 700, color: '#e8b931' }}>₹{u.balance.toFixed(2)}</span>
                </td>
                {PORTALS.map(p => {
                  const key = `${u.id}:${p.key}`;
                  const hasAccess = !!u.access[p.key];
                  return (
                    <td key={p.key} style={styles.td}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <button
                          onClick={() => toggleAccess(u, p.key)}
                          style={{
                            ...styles.accessBtn,
                            background: hasAccess ? '#dcfce7' : '#f3f4f6',
                            color: hasAccess ? '#16a34a' : '#6b7280',
                            border: hasAccess ? '1px solid #86efac' : '1px solid #e5e7eb',
                          }}
                        >
                          <FiUserCheck size={13} />
                          {hasAccess ? 'Access granted' : 'No access'}
                        </button>
                        {hasAccess && (
                          <div style={{ display: 'flex', gap: 4 }}>
                            <input
                              type="number"
                              step="0.0001"
                              min="0"
                              placeholder={p.unit}
                              value={rateInputs[key] ?? ''}
                              onChange={(e) => setRateInputs(prev => ({ ...prev, [key]: e.target.value }))}
                              style={styles.rateInput}
                            />
                            <button
                              onClick={() => saveRate(u, p.key)}
                              disabled={savingKey === key}
                              style={styles.saveBtn}
                            >
                              {savingKey === key ? '...' : 'Save'}
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td style={styles.td} colSpan={2 + PORTALS.length}>
                  <div style={{ padding: 24, textAlign: 'center', color: '#9ca3af' }}>No users found</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} accent={ACCENT} />
    </div>
  );
};

const styles = {
  card: {
    background: 'white', borderRadius: 14, boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
    border: '1px solid #e5e7eb', overflow: 'auto',
  },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: {
    textAlign: 'left', padding: '12px 16px', fontSize: 13, fontWeight: 700,
    color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.5,
    borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap',
  },
  td: {
    padding: '12px 16px', borderBottom: '1px solid #f3f4f6', fontSize: 15, verticalAlign: 'top',
  },
  accessBtn: {
    display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px',
    borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap',
  },
  rateInput: {
    width: 90, padding: '6px 8px', border: '1px solid #e5e7eb', borderRadius: 8,
    fontSize: 14, outline: 'none', background: '#f9fafb',
  },
  saveBtn: {
    padding: '6px 10px', background: '#e8b931', color: '#111827', border: 'none',
    borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600,
  },
};

export default UserAccess;
