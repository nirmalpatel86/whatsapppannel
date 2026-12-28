import { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import alert from '../../utils/alert';
import { FiPlus, FiTrash2, FiEdit2, FiX, FiWifi, FiCopy } from 'react-icons/fi';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination from '../../components/Pagination';

const ACCENT = '#3B82F6';

const SmsRoutes = () => {
  const [showCreate, setShowCreate] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [dlrWebhookUrl, setDlrWebhookUrl] = useState('');
  const [form, setForm] = useState({ name: '', routeType: 'transactional', smscId: '', apiUrl: '', apiUsername: '', apiPassword: '', dlrUrl: '', dlrIdRegex: '', costPerSms: '0' });

  const fetchRoutes = useCallback(async (params) => {
    const res = await api.get('/sms/routes', { params });
    return res.data;
  }, []);

  const {
    rows: routes, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchRoutes, { initialFilters: { search: '' } });

  useEffect(() => {
    api.get('/sms/routes/dlr-info').then(res => setDlrWebhookUrl(res.data.dlrWebhookUrl || '')).catch(() => {});
  }, []);

  const resetForm = () => setForm({ name: '', routeType: 'transactional', smscId: '', apiUrl: '', apiUsername: '', apiPassword: '', dlrUrl: '', dlrIdRegex: '', costPerSms: '0' });

  const createRoute = async () => {
    if (!form.name || !form.routeType) { alert.error('Name and type are required'); return; }
    try {
      await api.post('/sms/routes', { ...form, costPerSms: parseFloat(form.costPerSms) || 0 });
      alert.success('Route created');
      setShowCreate(false);
      resetForm();
      reload();
    } catch (err) { alert.error(err.response?.data?.error || 'Failed to create'); }
  };

  const openEdit = (r) => {
    setEditItem(r);
    setForm({ name: r.name, routeType: r.routeType, smscId: r.smscId || '', apiUrl: r.apiUrl || '', apiUsername: r.apiUsername || '', apiPassword: '', dlrUrl: r.dlrUrl || '', dlrIdRegex: r.dlrIdRegex || '', costPerSms: String(r.costPerSms || 0) });
    setShowCreate(false);
  };

  const saveEdit = async () => {
    try {
      const data = { ...form, costPerSms: parseFloat(form.costPerSms) || 0 };
      if (!data.apiPassword) delete data.apiPassword;
      await api.put(`/sms/routes/${editItem.id}`, data);
      alert.success('Route updated');
      setEditItem(null);
      resetForm();
      reload();
    } catch (err) { alert.error(err.response?.data?.error || 'Failed to update'); }
  };

  const deleteRoute = async (id) => {
    if (!window.confirm('Delete this route?')) return;
    try {
      await api.delete(`/sms/routes/${id}`);
      alert.success('Route deleted');
      reload();
    } catch (err) { alert.error('Failed to delete'); }
  };

  const typeColors = { transactional: '#3B82F6', promotional: '#f59e0b', otp: '#22c55e', premium: '#8b5cf6' };

  if (loading && routes.length === 0) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  const formPanel = (isEdit) => (
    <div className="rp-modal-overlay" style={styles.modalOverlay} onClick={() => { (isEdit ? setEditItem(null) : setShowCreate(false)); resetForm(); }}>
    <div className="rp-modal" style={styles.modal} onClick={e => e.stopPropagation()}>
      <div style={styles.modalHeader}>
        <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#111827' }}>{isEdit ? 'Edit Route' : 'Add Route'}</h3>
        <button onClick={() => { isEdit ? setEditItem(null) : setShowCreate(false); resetForm(); }} style={{ ...styles.iconBtn, padding: 6, borderRadius: 8, background: '#f3f4f6' }}><FiX size={18} /></button>
      </div>
      <div style={styles.modalBody}>
      <div className="rp-form-grid" style={styles.formGrid}>
        <div style={styles.field}>
          <label style={styles.label}>Route Name *</label>
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={styles.input} placeholder="e.g. Airtel Trans" />
        </div>
        <div style={styles.field}>
          <label style={styles.label}>Route Type *</label>
          <select value={form.routeType} onChange={e => setForm({ ...form, routeType: e.target.value })} style={styles.input}>
            <option value="transactional">Transactional</option>
            <option value="promotional">Promotional</option>
            <option value="otp">OTP</option>
            <option value="premium">Premium</option>
          </select>
        </div>
        <div style={styles.field}>
          <label style={styles.label}>SMSC ID</label>
          <input value={form.smscId} onChange={e => setForm({ ...form, smscId: e.target.value })} style={styles.input} placeholder="SMSC identifier" />
        </div>
        <div style={styles.field}>
          <label style={styles.label}>Cost Per SMS</label>
          <input type="number" step="0.001" value={form.costPerSms} onChange={e => setForm({ ...form, costPerSms: e.target.value })} style={styles.input} />
        </div>
      </div>
      <div style={styles.field}>
        <label style={styles.label}>API URL</label>
        <input value={form.apiUrl} onChange={e => setForm({ ...form, apiUrl: e.target.value })} style={styles.input} placeholder="https://api.gateway.com/send" />
      </div>
      <div className="rp-form-grid" style={styles.formGrid}>
        <div style={styles.field}>
          <label style={styles.label}>API Username</label>
          <input value={form.apiUsername} onChange={e => setForm({ ...form, apiUsername: e.target.value })} style={styles.input} />
        </div>
        <div style={styles.field}>
          <label style={styles.label}>API Password</label>
          <input type="password" value={form.apiPassword} onChange={e => setForm({ ...form, apiPassword: e.target.value })} style={styles.input} placeholder={isEdit ? '(unchanged)' : ''} />
        </div>
      </div>
      <div style={styles.field}>
        <label style={styles.label}>DLR URL (tell the carrier to call this)</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={dlrWebhookUrl} readOnly style={{ ...styles.input, background: '#f3f4f6', color: '#6b7280' }} />
          {dlrWebhookUrl && (
            <button type="button" onClick={() => navigator.clipboard?.writeText(dlrWebhookUrl)} style={styles.copyBtn} title="Copy"><FiCopy size={14} /></button>
          )}
        </div>
        <div style={{ fontSize: 13, color: '#9ca3af', marginTop: 4 }}>Give this URL to the carrier as the delivery-report callback for every route — it's shared across all routes.</div>
      </div>
      <div style={styles.field}>
        <label style={styles.label}>Legacy "DLR URL" field (optional, informational)</label>
        <input value={form.dlrUrl} onChange={e => setForm({ ...form, dlrUrl: e.target.value })} style={styles.input} placeholder="Carrier's own DLR documentation/URL, if you want to note it" />
      </div>
      <div style={styles.field}>
        <label style={styles.label}>DLR Message-ID Regex (advanced, optional)</label>
        <input value={form.dlrIdRegex} onChange={e => setForm({ ...form, dlrIdRegex: e.target.value })} style={styles.input} placeholder="e.g. ^OK:(\w+)$" />
        <div style={{ fontSize: 13, color: '#9ca3af', marginTop: 4 }}>One capture group that pulls the carrier's message id out of its send-API response text. Leave blank to use the raw response as-is.</div>
      </div>
      </div>
      <div style={styles.modalFooter}>
        <button onClick={() => { isEdit ? setEditItem(null) : setShowCreate(false); resetForm(); }} style={styles.secondaryBtn}>Cancel</button>
        <button onClick={isEdit ? saveEdit : createRoute} style={styles.primaryBtn}>{isEdit ? 'Save Changes' : 'Create Route'}</button>
      </div>
    </div>
    </div>
  );

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div className="rp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>SMS Routes</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>{total} routes configured</p>
        </div>
        <button onClick={() => { setShowCreate(true); setEditItem(null); resetForm(); }} style={styles.primaryBtn}>
          <FiPlus size={18} /> Add Route
        </button>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          value={filters.search}
          onChange={e => setFilters({ ...filters, search: e.target.value })}
          placeholder="Search routes..."
          style={{ ...styles.input, maxWidth: 240 }}
        />
        {filters.search && (
          <button onClick={resetFilters} style={styles.secondaryBtn}>Clear Filters</button>
        )}
      </div>

      {showCreate && !editItem && formPanel(false)}
      {editItem && formPanel(true)}

      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(min(350px, 100%), 1fr))' }}>
        {routes.map(r => (
          <div key={r.id} style={styles.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 600, color: '#111827' }}>{r.name}</h3>
                <span style={{
                  padding: '3px 10px', borderRadius: 12, fontSize: 13, fontWeight: 600,
                  background: (typeColors[r.routeType] || '#6b7280') + '15',
                  color: typeColors[r.routeType] || '#6b7280', textTransform: 'uppercase',
                }}>{r.routeType}</span>
              </div>
              <span style={{
                padding: '4px 10px', borderRadius: 12, fontSize: 14, fontWeight: 600,
                background: r.isActive ? '#dcfce7' : '#fef2f2',
                color: r.isActive ? '#16a34a' : '#dc2626',
              }}>{r.isActive ? 'Active' : 'Inactive'}</span>
            </div>
            <div style={{ marginTop: 12, fontSize: 15, color: '#6b7280' }}>
              {r.smscId && <div>SMSC: <strong>{r.smscId}</strong></div>}
              <div>Cost: <strong style={{ color: ACCENT }}>₹{(r.costPerSms || 0).toFixed(3)}/SMS</strong></div>
              {r.apiUrl && <div style={{ marginTop: 4, fontSize: 14, color: '#9ca3af', wordBreak: 'break-all' }}>{r.apiUrl}</div>}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button onClick={() => openEdit(r)} style={{ ...styles.actionBtn, color: ACCENT }}><FiEdit2 size={14} /> Edit</button>
              <button onClick={() => deleteRoute(r.id)} style={{ ...styles.actionBtn, color: '#ef4444' }}><FiTrash2 size={14} /> Delete</button>
            </div>
          </div>
        ))}
      </div>

      {routes.length === 0 && !showCreate && (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>
          <FiWifi size={48} style={{ opacity: 0.3, marginBottom: 12 }} />
          <h3 style={{ color: '#6b7280', margin: '0 0 8px' }}>No routes configured</h3>
          <p style={{ margin: 0, fontSize: 16 }}>{filters.search ? 'No routes match this search.' : 'Add an SMS gateway route to start sending messages.'}</p>
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} accent={ACCENT} />
    </div>
  );
};

const styles = {
  primaryBtn: { display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px', background: ACCENT, color: 'white', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer', fontSize: 16, boxShadow: `0 2px 8px ${ACCENT}40` },
  secondaryBtn: { padding: '10px 20px', background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16 },
  iconBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 4 },
  modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(4px)' },
  modal: { background: 'white', borderRadius: 16, width: '100%', maxWidth: 620, boxShadow: '0 20px 60px rgba(0,0,0,0.15)', overflow: 'hidden', maxHeight: '90vh', display: 'flex', flexDirection: 'column' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '20px 24px', borderBottom: '1px solid #f3f4f6', flexShrink: 0 },
  modalBody: { padding: '20px 24px', overflow: 'auto', flex: 1 },
  modalFooter: { display: 'flex', justifyContent: 'flex-end', gap: 12, padding: '16px 24px', borderTop: '1px solid #f3f4f6', background: '#f9fafb', flexShrink: 0 },
  formGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 16 },
  field: { marginBottom: 12 },
  label: { display: 'block', marginBottom: 6, fontWeight: 500, color: '#374151', fontSize: 15 },
  input: { width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 10, fontSize: 16, outline: 'none', boxSizing: 'border-box', background: '#f9fafb' },
  card: { background: 'white', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb' },
  actionBtn: { display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, cursor: 'pointer', fontSize: 15, fontWeight: 500 },
  copyBtn: { display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 12px', background: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: 10, cursor: 'pointer' },
};

export default SmsRoutes;
