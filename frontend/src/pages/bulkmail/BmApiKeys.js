import { useState, useCallback } from 'react';
import api from '../../services/api';
import alert from '../../utils/alert';
import { FiPlus, FiTrash2, FiKey, FiCopy, FiEye, FiEyeOff } from 'react-icons/fi';
import ApiDocCard from '../../components/ApiDocCard';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination from '../../components/Pagination';

const ACCENT = '#3B82F6';
const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:4001/api';

const BmApiKeys = () => {
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '' });
  const [visibleKeys, setVisibleKeys] = useState(new Set());

  const fetchKeys = useCallback(async (params) => {
    const res = await api.get('/bulkmail/api-keys', { params });
    return res.data;
  }, []);

  const {
    rows: keys, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchKeys, { initialFilters: { search: '' } });

  const createKey = async () => {
    if (!form.name.trim()) { alert.error('Name is required'); return; }
    try {
      const res = await api.post('/bulkmail/api-keys', { name: form.name });
      alert.success('API key created');
      if (res.data.apiKey?.apiKey) {
        alert.success(`Key: ${res.data.apiKey.apiKey} (save it now, it won't be shown again)`);
      }
      setShowCreate(false); setForm({ name: '' }); reload();
    } catch (err) { alert.error(err.response?.data?.error || 'Failed to create'); }
  };

  const deleteKey = async (id) => {
    if (!window.confirm('Delete this API key? This cannot be undone.')) return;
    try { await api.delete(`/bulkmail/api-keys/${id}`); alert.success('Key deleted'); reload(); }
    catch { alert.error('Failed to delete'); }
  };

  const toggleActive = async (id, isActive) => {
    try { await api.put(`/bulkmail/api-keys/${id}`, { isActive: !isActive }); alert.success(isActive ? 'Key deactivated' : 'Key activated'); reload(); }
    catch { alert.error('Failed to update'); }
  };

  const copyKey = (key) => {
    navigator.clipboard.writeText(key);
    alert.success('API key copied to clipboard');
  };

  const toggleVisible = (id) => {
    setVisibleKeys(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };

  if (loading && keys.length === 0) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div className="rp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>API Keys</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>{total} keys</p>
        </div>
        <button onClick={() => setShowCreate(true)} style={styles.primaryBtn}><FiPlus size={18} /> Generate Key</button>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          value={filters.search}
          onChange={e => setFilters({ ...filters, search: e.target.value })}
          placeholder="Search key name..."
          style={{ ...styles.input, maxWidth: 240 }}
        />
        {filters.search && <button onClick={resetFilters} style={styles.secondaryBtn}>Clear Filters</button>}
      </div>

      {showCreate && (
        <div style={styles.createPanel}>
          <h3 style={{ margin: '0 0 16px', fontSize: 18, fontWeight: 600, color: '#111827' }}>Generate New API Key</h3>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <label style={styles.label}>Key Name *</label>
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={styles.input} placeholder="e.g. Production API Key" />
            </div>
            <button onClick={createKey} style={styles.primaryBtn}>Generate</button>
            <button onClick={() => setShowCreate(false)} style={styles.secondaryBtn}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {keys.map(k => (
          <div key={k.id} style={styles.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={styles.keyIcon}><FiKey size={18} /></div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 17, color: '#111827' }}>{k.name}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                    <code style={{ fontSize: 15, color: '#6b7280', background: '#f9fafb', padding: '2px 8px', borderRadius: 6, fontFamily: 'monospace' }}>
                      {visibleKeys.has(k.id) ? k.apiKey : `${k.apiKey?.substring(0, 8)}${'•'.repeat(24)}`}
                    </code>
                    <button onClick={() => toggleVisible(k.id)} style={styles.miniBtn}>
                      {visibleKeys.has(k.id) ? <FiEyeOff size={13} /> : <FiEye size={13} />}
                    </button>
                    <button onClick={() => copyKey(k.apiKey)} style={styles.miniBtn}><FiCopy size={13} /></button>
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ padding: '3px 10px', borderRadius: 12, fontSize: 13, fontWeight: 600, background: k.isActive !== false ? '#22c55e20' : '#ef444420', color: k.isActive !== false ? '#22c55e' : '#ef4444' }}>
                  {k.isActive !== false ? 'Active' : 'Inactive'}
                </span>
                <button onClick={() => toggleActive(k.id, k.isActive !== false)} style={{ ...styles.actionBtn, fontSize: 13, padding: '4px 10px' }}>
                  {k.isActive !== false ? 'Disable' : 'Enable'}
                </button>
                <button onClick={() => deleteKey(k.id)} style={styles.actionBtn}><FiTrash2 size={14} color="#ef4444" /></button>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 10, fontSize: 14, color: '#9ca3af' }}>
              <span>Created: {k.createdAt ? new Date(k.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}</span>
              {k.lastUsedAt && <span>Last used: {new Date(k.lastUsedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>}
            </div>
          </div>
        ))}
      </div>

      {total === 0 && !showCreate && (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>
          <FiKey size={48} style={{ opacity: 0.3, marginBottom: 12 }} />
          <h3 style={{ color: '#6b7280', margin: '0 0 8px' }}>No API keys</h3>
          <p style={{ margin: 0, fontSize: 16 }}>
            {filters.search ? 'No API keys match this search.' : 'Generate an API key to integrate with external services.'}
          </p>
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} accent={ACCENT} />

      <div style={{ marginTop: 28 }}>
        <ApiDocCard
          title="Send Email API"
          endpoint={`${API_BASE}/bulkmail/send-email`}
          headers={[{ key: 'Content-Type', value: 'application/json' }]}
          parameters={[
            { field: 'api_key', type: 'string', description: 'Your BulkMail API Key' },
            { field: 'to', type: 'string', description: 'Recipient email address' },
            { field: 'subject', type: 'string', description: 'Email subject' },
            { field: 'message', type: 'string', description: 'Email body (HTML supported)' },
          ]}
          curlCode={`curl --location '${API_BASE}/bulkmail/send-email' \\\n--header 'Content-Type: application/json' \\\n--data '{\n    "api_key": "Your API Key",\n    "to": "recipient@example.com",\n    "subject": "Subject Here",\n    "message": "<p>Your email content</p>"\n}'`}
          accent={ACCENT}
        />
      </div>
    </div>
  );
};

const styles = {
  primaryBtn: { display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px', background: ACCENT, color: '#ffffff', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer', fontSize: 16, boxShadow: '0 2px 8px rgba(59,130,246,0.25)' },
  secondaryBtn: { padding: '10px 20px', background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16 },
  createPanel: { background: 'white', borderRadius: 14, padding: 24, marginBottom: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb' },
  label: { display: 'block', marginBottom: 6, fontWeight: 500, color: '#374151', fontSize: 15 },
  input: { width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 10, fontSize: 16, outline: 'none', boxSizing: 'border-box', background: '#f9fafb' },
  card: { background: 'white', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb' },
  keyIcon: { width: 42, height: 42, borderRadius: 10, background: `${ACCENT}12`, color: ACCENT, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  actionBtn: { background: '#f9fafb', border: '1px solid #e5e7eb', cursor: 'pointer', padding: '6px 8px', borderRadius: 8 },
  miniBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 2, display: 'flex', alignItems: 'center' },
};

export default BmApiKeys;
