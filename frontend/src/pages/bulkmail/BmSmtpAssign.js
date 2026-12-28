import { useState, useCallback } from 'react';
import api from '../../services/api';
import alert from '../../utils/alert';
import { FiShare2, FiSave, FiX } from 'react-icons/fi';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination from '../../components/Pagination';

const ACCENT = '#3B82F6';
const CATEGORIES = [
  { key: 'api', label: 'API Send' },
  { key: 'quick', label: 'Quick Send' },
  { key: 'campaign', label: 'Campaign Send' },
];

const serverLabel = (s) => `${s.name || s.host} (${s.host})`;

const BmSmtpAssign = () => {
  const [servers, setServers] = useState([]);
  const [resellers, setResellers] = useState([]);
  const [edits, setEdits] = useState({}); // userId -> { api, quick, campaign, perHrLimit }
  const [savingId, setSavingId] = useState(null);
  const [serverSearch, setServerSearch] = useState({}); // `${userId}:${category}` -> search string

  const fetchData = useCallback(async (params) => {
    const res = await api.get('/bulkmail/smtp/assignments', { params });
    setServers(res.data.servers || []);
    setResellers(res.data.resellers || []);
    return res.data;
  }, []);

  const {
    rows: users, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchData, { initialFilters: { search: '', role: '', tenantId: '' } });

  const getEdit = (u) => edits[u.id] || {
    api: u.assignments.api,
    quick: u.assignments.quick,
    campaign: u.assignments.campaign,
    perHrLimit: u.perHrLimit || 100,
  };

  const setEdit = (userId, patch) => {
    setEdits((prev) => ({ ...prev, [userId]: { ...getEditForId(userId), ...patch } }));
  };

  const getEditForId = (userId) => {
    const u = users.find((x) => x.id === userId);
    return edits[userId] || {
      api: u.assignments.api,
      quick: u.assignments.quick,
      campaign: u.assignments.campaign,
      perHrLimit: u.perHrLimit || 100,
    };
  };

  const toggleSmtp = (userId, category, smtpId) => {
    const cur = getEditForId(userId);
    const list = cur[category] || [];
    const next = list.includes(smtpId) ? list.filter((id) => id !== smtpId) : [...list, smtpId];
    setEdit(userId, { [category]: next });
  };

  const save = async (userId) => {
    const e = getEditForId(userId);
    setSavingId(userId);
    try {
      await api.post('/bulkmail/smtp/assignments', {
        userId,
        api: e.api,
        quick: e.quick,
        campaign: e.campaign,
        perHrLimit: e.perHrLimit,
      });
      alert.success('SMTP assignments saved');
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to save');
    } finally {
      setSavingId(null);
    }
  };

  if (loading && users.length === 0) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>SMTP Assign</h2>
        <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>
          Give each reseller/user access to specific SMTP servers for API, Quick Send and Campaign sends, and set their per-hour send limit.
          {' '}{total} user{total === 1 ? '' : 's'}.
        </p>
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
          <option value="reseller">Reseller</option>
          <option value="user">User</option>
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
          <button onClick={resetFilters} style={styles.clearBtn}>
            <FiX size={14} /> Clear Filters
          </button>
        )}
      </div>

      {servers.length === 0 && (
        <div style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>
          <FiShare2 size={40} style={{ opacity: 0.3, marginBottom: 10 }} />
          <p style={{ margin: 0, fontSize: 16 }}>No SMTP servers yet — add one under SMTP Servers first.</p>
        </div>
      )}

      {total === 0 && servers.length > 0 && (
        <div style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>
          <p style={{ margin: 0, fontSize: 16 }}>
            {filters.search || filters.role || filters.tenantId ? 'No users match these filters.' : 'No resellers or users to assign yet.'}
          </p>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {users.map((u) => {
          const e = getEdit(u);
          return (
            <div key={u.id} style={styles.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 17, color: '#111827' }}>{u.name}</div>
                  <div style={{ fontSize: 14, color: '#9ca3af' }}>{u.phone} · {u.email || 'no email'} · <span style={{ textTransform: 'capitalize' }}>{u.role}</span></div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <label style={{ fontSize: 14, color: '#374151', fontWeight: 500 }}>Per Hour Limit</label>
                  <input
                    type="number" min="1" style={styles.limitInput}
                    value={e.perHrLimit}
                    onChange={(ev) => setEdit(u.id, { perHrLimit: ev.target.value })}
                  />
                  <button onClick={() => save(u.id)} disabled={savingId === u.id} style={styles.saveBtn}>
                    <FiSave size={14} /> {savingId === u.id ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                {CATEGORIES.map((cat) => {
                  const searchKey = `${u.id}:${cat.key}`;
                  const q = (serverSearch[searchKey] || '').trim().toLowerCase();
                  const visibleServers = q ? servers.filter((s) => serverLabel(s).toLowerCase().includes(q)) : servers;
                  return (
                    <div key={cat.key}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#374151', marginBottom: 8 }}>{cat.label}</div>
                      {servers.length > 5 && (
                        <input
                          value={serverSearch[searchKey] || ''}
                          onChange={(ev) => setServerSearch((prev) => ({ ...prev, [searchKey]: ev.target.value }))}
                          placeholder="Search SMTP..."
                          style={styles.serverSearchInput}
                        />
                      )}
                      <div style={styles.checkboxList}>
                        {visibleServers.length === 0 && (
                          <div style={{ fontSize: 13, color: '#9ca3af' }}>{servers.length === 0 ? 'No servers' : 'No servers match'}</div>
                        )}
                        {visibleServers.map((s) => (
                          <label key={s.id} style={styles.checkboxRow}>
                            <input
                              type="checkbox"
                              checked={(e[cat.key] || []).includes(s.id)}
                              onChange={() => toggleSmtp(u.id, cat.key, s.id)}
                            />
                            <span style={{ fontSize: 14, color: s.isActive === false ? '#9ca3af' : '#374151' }}>
                              {serverLabel(s)}{s.isActive === false ? ' (inactive)' : ''}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} accent={ACCENT} />
    </div>
  );
};

const styles = {
  card: { background: 'white', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb' },
  limitInput: { width: 80, padding: '8px 10px', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 15, background: '#f9fafb' },
  saveBtn: { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: ACCENT, color: '#fff', border: 'none', borderRadius: 8, fontWeight: 600, cursor: 'pointer', fontSize: 14 },
  checkboxList: { border: '1px solid #e5e7eb', borderRadius: 10, padding: 10, maxHeight: 160, overflowY: 'auto', background: '#f9fafb', display: 'flex', flexDirection: 'column', gap: 6 },
  checkboxRow: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' },
  input: { padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 10, fontSize: 15, outline: 'none', boxSizing: 'border-box', background: '#f9fafb' },
  secondaryBtn: { padding: '10px 16px', background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 15 },
  clearBtn: {
    display: 'flex', alignItems: 'center', gap: 6, padding: '10px 16px',
    background: '#fff', color: '#ef4444', border: '1px solid #fecaca', borderRadius: 10,
    cursor: 'pointer', fontSize: 15, fontWeight: 600,
  },
  serverSearchInput: {
    width: '100%', padding: '6px 10px', marginBottom: 6, border: '1px solid #e5e7eb',
    borderRadius: 8, fontSize: 13, outline: 'none', boxSizing: 'border-box', background: '#fff',
  },
};

export default BmSmtpAssign;
