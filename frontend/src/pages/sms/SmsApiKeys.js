import { useState, useCallback } from 'react';
import api from '../../services/api';
import Swal from 'sweetalert2';
import { FiPlus, FiTrash2, FiKey, FiCopy, FiEye, FiEyeOff, FiX } from 'react-icons/fi';
import ApiDocCard from '../../components/ApiDocCard';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination from '../../components/Pagination';

const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:4001/api';
const ACCENT = '#3B82F6';

const SmsApiKeys = () => {
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '' });
  const [visibleKeys, setVisibleKeys] = useState(new Set());

  const fetchKeys = useCallback(async (params) => {
    const res = await api.get('/sms/api-keys', { params });
    return res.data;
  }, []);

  const {
    rows: keys, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchKeys, { initialFilters: { search: '' } });

  const createKey = async () => {
    if (!form.name.trim()) { Swal.fire({ icon: 'warning', title: 'Required', text: 'Key name is required' }); return; }
    try {
      const res = await api.post('/sms/api-keys', form);
      Swal.fire({ icon: 'success', title: 'API Key Created', html: `<p style="font-size:13px">Your API key:</p><code style="font-size:12px;word-break:break-all">${res.data.apiKey?.apiKey || 'Created'}</code><p style="font-size:12px;color:#ef4444;margin-top:12px">Save this key now! It won't be shown again.</p>` });
      setShowCreate(false); setForm({ name: '' }); reload();
    } catch (err) { Swal.fire({ icon: 'error', title: 'Error', text: err.response?.data?.error || 'Failed' }); }
  };

  const deleteKey = async (id, name) => {
    const r = await Swal.fire({ title: 'Delete API Key?', text: `Delete "${name}"?`, icon: 'warning', showCancelButton: true, confirmButtonColor: '#ef4444', confirmButtonText: 'Delete' });
    if (!r.isConfirmed) return;
    try { await api.delete(`/sms/api-keys/${id}`); reload(); } catch (err) { Swal.fire({ icon: 'error', title: 'Error' }); }
  };

  const copyKey = (key) => {
    navigator.clipboard.writeText(key);
    Swal.fire({ icon: 'success', title: 'Copied!', timer: 800, showConfirmButton: false });
  };

  const toggleVisible = (id) => setVisibleKeys(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div className="rp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>SMS API Keys</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>{total} API keys</p>
        </div>
        <button onClick={() => setShowCreate(true)} style={styles.primaryBtn}><FiPlus size={18} /> Create Key</button>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          value={filters.search}
          onChange={e => setFilters({ ...filters, search: e.target.value })}
          placeholder="Search by name..."
          style={{ ...styles.input, maxWidth: 240 }}
        />
        {filters.search && (
          <button onClick={resetFilters} style={styles.secondaryBtn}>Clear Filters</button>
        )}
      </div>

      {showCreate && (
        <div className="rp-modal-overlay" style={styles.modalOverlay} onClick={() => setShowCreate(false)}>
          <div className="rp-modal" style={styles.modal} onClick={e => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#111827' }}>Create API Key</h3>
              <button onClick={() => setShowCreate(false)} style={{ ...styles.iconBtn, padding: 6, borderRadius: 8, background: '#f3f4f6' }}><FiX size={18} /></button>
            </div>
            <div style={styles.modalBody}>
              <label style={styles.label}>Key Name *</label>
              <input value={form.name} onChange={e => setForm({ name: e.target.value })} style={styles.input} placeholder="e.g. Production API" />
            </div>
            <div style={styles.modalFooter}>
              <button onClick={() => setShowCreate(false)} style={styles.secondaryBtn}>Cancel</button>
              <button onClick={createKey} style={styles.primaryBtn}>Create</button>
            </div>
          </div>
        </div>
      )}

      <div className="rp-table-wrap" style={styles.tableWrapper}>
        <table style={styles.table}>
          <thead>
            <tr><th style={styles.th}>Name</th><th style={styles.th}>API Key</th><th style={styles.th}>Active</th><th style={styles.th}>Created</th><th style={styles.th}>Last Used</th><th style={styles.th}>Actions</th></tr>
          </thead>
          <tbody>
            {keys.map(k => (
              <tr key={k.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td style={styles.td}><span style={{ fontWeight: 500, color: '#111827' }}>{k.name}</span></td>
                <td style={styles.td}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <code style={{ fontSize: 14, color: '#6b7280', maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {visibleKeys.has(k.id) ? k.apiKey : `${k.apiKey?.substring(0, 8)}${'*'.repeat(24)}`}
                    </code>
                    <button onClick={() => toggleVisible(k.id)} style={styles.iconBtn}>
                      {visibleKeys.has(k.id) ? <FiEyeOff size={14} /> : <FiEye size={14} />}
                    </button>
                    <button onClick={() => copyKey(k.apiKey)} style={styles.iconBtn}><FiCopy size={14} /></button>
                  </div>
                </td>
                <td style={styles.td}><span style={{ color: k.isActive ? '#22c55e' : '#ef4444', fontWeight: 600, fontSize: 14 }}>{k.isActive ? 'Active' : 'Inactive'}</span></td>
                <td style={{ ...styles.td, fontSize: 14, color: '#9ca3af' }}>{new Date(k.createdAt).toLocaleDateString('en-IN')}</td>
                <td style={{ ...styles.td, fontSize: 14, color: '#9ca3af' }}>{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString('en-IN') : 'Never'}</td>
                <td style={styles.td}>
                  <button onClick={() => deleteKey(k.id, k.name)} style={styles.actionBtn}><FiTrash2 size={14} color="#ef4444" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {keys.length === 0 && !loading && (
          <div style={{ padding: 60, textAlign: 'center', color: '#9ca3af' }}>
            <FiKey size={36} style={{ opacity: 0.3, marginBottom: 8 }} />
            <p style={{ margin: 0, fontWeight: 500, color: '#6b7280' }}>{filters.search ? 'No API keys match this search.' : 'No API keys yet'}</p>
          </div>
        )}
      </div>

      <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} accent={ACCENT} />

      <div style={{ marginTop: 28 }}>
        <ApiDocCard
          title="Send SMS API"
          endpoint={`${API_BASE}/sms/send-message`}
          headers={[{ key: 'Content-Type', value: 'application/json' }]}
          parameters={[
            { field: 'api_key', type: 'string', description: 'Your SMS API Key' },
            { field: 'to', type: 'string', description: 'Mobile number with country code' },
            { field: 'message', type: 'string', description: 'Text message' },
          ]}
          curlCode={`curl --location '${API_BASE}/sms/send-message' \\\n--header 'Content-Type: application/json' \\\n--data '{\n    "api_key": "Your API Key",\n    "to": "917862XXXXXX",\n    "message": "Text Message"\n}'`}
          accent="#3B82F6"
        />
      </div>
    </div>
  );
};

const styles = {
  primaryBtn: { display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px', background: '#3B82F6', color: '#ffffff', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer', fontSize: 16, boxShadow: '0 2px 8px rgba(59,130,246,0.25)' },
  secondaryBtn: { padding: '10px 20px', background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16 },
  iconBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 4 },
  modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(4px)' },
  modal: { background: 'white', borderRadius: 16, width: '100%', maxWidth: 480, boxShadow: '0 20px 60px rgba(0,0,0,0.15)', overflow: 'hidden' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '20px 24px', borderBottom: '1px solid #f3f4f6' },
  modalBody: { padding: '20px 24px' },
  modalFooter: { display: 'flex', justifyContent: 'flex-end', gap: 12, padding: '16px 24px', borderTop: '1px solid #f3f4f6', background: '#f9fafb' },
  label: { display: 'block', marginBottom: 6, fontWeight: 500, color: '#374151', fontSize: 15 },
  input: { width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 10, fontSize: 16, outline: 'none', boxSizing: 'border-box', background: '#f9fafb' },
  tableWrapper: { background: 'white', borderRadius: 14, overflow: 'auto', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: '12px 14px', borderBottom: '2px solid #f3f4f6', fontSize: 13, fontWeight: 600, color: '#9ca3af', background: '#f9fafb', textTransform: 'uppercase', letterSpacing: 0.5 },
  td: { padding: '12px 14px', fontSize: 15, color: '#374151' },
  actionBtn: { background: '#f9fafb', border: '1px solid #e5e7eb', cursor: 'pointer', padding: '6px 8px', borderRadius: 8 },
};

export default SmsApiKeys;
