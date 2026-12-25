import { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import alert from '../../utils/alert';
import { FiShare2, FiSave } from 'react-icons/fi';

const ACCENT = '#3B82F6';
const CATEGORIES = [
  { key: 'api', label: 'API Send' },
  { key: 'quick', label: 'Quick Send' },
  { key: 'campaign', label: 'Campaign Send' },
];

const serverLabel = (s) => `${s.name || s.host} (${s.host})`;

const BmSmtpAssign = () => {
  const [users, setUsers] = useState([]);
  const [servers, setServers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState({}); // userId -> { api, quick, campaign, perHrLimit }
  const [savingId, setSavingId] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      const res = await api.get('/bulkmail/smtp/assignments');
      setUsers(res.data.users || []);
      setServers(res.data.servers || []);
    } catch {
      alert.error('Failed to load SMTP assignments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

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
      fetchData();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to save');
    } finally {
      setSavingId(null);
    }
  };

  if (loading) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  return (
    <div style={{ padding: '24px 28px' }}>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>SMTP Assign</h2>
        <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>
          Give each reseller/user access to specific SMTP servers for API, Quick Send and Campaign sends, and set their per-hour send limit.
        </p>
      </div>

      {servers.length === 0 && (
        <div style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>
          <FiShare2 size={40} style={{ opacity: 0.3, marginBottom: 10 }} />
          <p style={{ margin: 0, fontSize: 16 }}>No SMTP servers yet — add one under SMTP Servers first.</p>
        </div>
      )}

      {users.length === 0 && servers.length > 0 && (
        <div style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>
          <p style={{ margin: 0, fontSize: 16 }}>No resellers or users to assign yet.</p>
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
                {CATEGORIES.map((cat) => (
                  <div key={cat.key}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#374151', marginBottom: 8 }}>{cat.label}</div>
                    <div style={styles.checkboxList}>
                      {servers.length === 0 && <div style={{ fontSize: 13, color: '#9ca3af' }}>No servers</div>}
                      {servers.map((s) => (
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
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const styles = {
  card: { background: 'white', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb' },
  limitInput: { width: 80, padding: '8px 10px', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 15, background: '#f9fafb' },
  saveBtn: { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: ACCENT, color: '#fff', border: 'none', borderRadius: 8, fontWeight: 600, cursor: 'pointer', fontSize: 14 },
  checkboxList: { border: '1px solid #e5e7eb', borderRadius: 10, padding: 10, maxHeight: 160, overflowY: 'auto', background: '#f9fafb', display: 'flex', flexDirection: 'column', gap: 6 },
  checkboxRow: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' },
};

export default BmSmtpAssign;
