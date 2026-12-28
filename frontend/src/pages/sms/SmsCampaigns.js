import { useState, useCallback, useRef } from 'react';
import api from '../../services/api';
import Swal from 'sweetalert2';
import { FiPlus, FiX, FiPlay, FiPause, FiTrash2, FiNavigation, FiClock, FiUpload } from 'react-icons/fi';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination from '../../components/Pagination';

const ACCENT = '#3B82F6';

const extractVars = (text) => [...new Set((text.match(/\{#(\w+)#\}/g) || []).map(m => m.slice(2, -2)))];

const statusColors = {
  draft: { bg: '#f3f4f6', color: '#6b7280' },
  pending: { bg: '#fef3c7', color: '#92400e' },
  running: { bg: '#dbeafe', color: '#1d4ed8' },
  completed: { bg: '#d1fae5', color: '#065f46' },
  failed: { bg: '#fee2e2', color: '#991b1b' },
  paused: { bg: '#fef3c7', color: '#92400e' },
};

const SmsCampaigns = () => {
  const [showCreate, setShowCreate] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [senderIds, setSenderIds] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [groups, setGroups] = useState([]);
  const [form, setForm] = useState({
    name: '', templateId: '', senderIdId: '', routeId: '', message: '',
    numbers: '', groupId: '', isUnicode: false, messageType: 'text', scheduledAt: '',
    isPersonalized: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [uploadColumns, setUploadColumns] = useState([]);
  const [uploadRows, setUploadRows] = useState([]);
  const [phoneColumn, setPhoneColumn] = useState('');
  const [varColumnMap, setVarColumnMap] = useState({});
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  const detectedVars = extractVars(form.message);

  const fetchCampaigns = useCallback(async (params) => {
    const res = await api.get('/sms/campaigns', { params });
    return res.data;
  }, []);

  const {
    rows: campaigns, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchCampaigns, { initialFilters: { search: '', status: '' } });

  const loadFormData = async () => {
    try {
      const [tplRes, sidRes, routeRes, grpRes] = await Promise.all([
        api.get('/sms/templates', { params: { limit: 1000 } }),
        api.get('/sms/sender-ids', { params: { limit: 1000 } }),
        api.get('/sms/routes', { params: { limit: 1000 } }),
        api.get('/sms/groups', { params: { limit: 1000 } }),
      ]);
      setTemplates((tplRes.data.rows || []).filter(t => t.status === 'approved'));
      setSenderIds(sidRes.data.rows || []);
      setRoutes(routeRes.data.rows || []);
      setGroups(grpRes.data.rows || []);
    } catch (err) {}
  };

  const resetUpload = () => {
    setUploadColumns([]); setUploadRows([]); setPhoneColumn(''); setVarColumnMap({});
    if (fileRef.current) fileRef.current.value = '';
  };

  const openCreate = () => {
    loadFormData();
    setForm({ name: '', templateId: '', senderIdId: '', routeId: '', message: '', numbers: '', groupId: '', isUnicode: false, messageType: 'text', scheduledAt: '', isPersonalized: false });
    resetUpload();
    setShowCreate(true);
  };

  const handleTemplateSelect = (id) => {
    const tpl = templates.find(t => t.id === parseInt(id));
    if (tpl) {
      setForm(f => ({ ...f, templateId: id, message: tpl.body || '', senderIdId: tpl.senderIdId || f.senderIdId, routeId: tpl.routeId || f.routeId, isUnicode: tpl.isUnicode || false }));
    } else {
      setForm(f => ({ ...f, templateId: '' }));
    }
  };

  const togglePersonalized = (checked) => {
    setForm(f => ({ ...f, isPersonalized: checked }));
    resetUpload();
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/sms/campaigns/upload-preview', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      const columns = res.data.columns || [];
      setUploadColumns(columns);
      setUploadRows(res.data.rows || []);
      const guess = columns.find(c => /phone|mobile|number/i.test(c));
      setPhoneColumn(guess || columns[0] || '');
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.response?.data?.error || 'Failed to read file' });
      resetUpload();
    } finally {
      setUploading(false);
    }
  };

  const createCampaign = async () => {
    if (!form.name || !form.message || !form.senderIdId) {
      Swal.fire({ icon: 'warning', title: 'Required', text: 'Name, message and sender ID are required' });
      return;
    }

    const payload = {
      name: form.name,
      message: form.message,
      senderIdId: parseInt(form.senderIdId),
      routeId: form.routeId ? parseInt(form.routeId) : undefined,
      templateId: form.templateId ? parseInt(form.templateId) : undefined,
      messageType: form.isUnicode ? 'unicode' : form.messageType,
      scheduledAt: form.scheduledAt || undefined,
    };

    if (form.isPersonalized) {
      if (!uploadRows.length) {
        Swal.fire({ icon: 'warning', title: 'Required', text: 'Upload a recipient file first' });
        return;
      }
      if (!phoneColumn) {
        Swal.fire({ icon: 'warning', title: 'Required', text: 'Select which column holds the phone number' });
        return;
      }
      const missingMap = detectedVars.filter(v => !varColumnMap[v]);
      if (missingMap.length) {
        Swal.fire({ icon: 'warning', title: 'Map variables', text: `Select a column for: ${missingMap.join(', ')}` });
        return;
      }
      payload.isPersonalized = true;
      payload.personalizedRecipients = uploadRows.map(r => ({
        phone: r[phoneColumn],
        variables: Object.fromEntries(detectedVars.map(v => [v, r[varColumnMap[v]] ?? ''])),
      }));
    } else {
      const recipients = form.numbers.split(/[\n,;]+/).map(n => n.trim()).filter(Boolean);
      if (recipients.length === 0 && !form.groupId) {
        Swal.fire({ icon: 'warning', title: 'Required', text: 'Enter numbers or select a group' });
        return;
      }
      payload.recipients = recipients.length > 0 ? recipients : undefined;
      payload.groupId = form.groupId ? parseInt(form.groupId) : undefined;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/sms/campaigns', payload);
      const blockedCount = res.data.blockedCount || 0;
      Swal.fire({
        icon: 'success', title: 'Campaign Created!',
        text: blockedCount > 0 ? `${blockedCount} number(s) were skipped (DND/blocklist)` : undefined,
        timer: blockedCount > 0 ? 2500 : 1500, showConfirmButton: false,
      });
      setShowCreate(false);
      reload();
    } catch (err) {
      const data = err.response?.data;
      const detail = data?.invalidRows?.length
        ? ` (e.g. row ${data.invalidRows[0].row}: ${data.invalidRows[0].reason})`
        : '';
      Swal.fire({ icon: 'error', title: 'Error', text: (data?.error || 'Failed to create') + detail });
    } finally {
      setSubmitting(false);
    }
  };

  const startCampaign = async (id) => {
    try {
      await api.post(`/sms/campaigns/${id}/start`);
      Swal.fire({ icon: 'success', title: 'Campaign Started', timer: 1200, showConfirmButton: false });
      reload();
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.response?.data?.error || 'Failed to start' });
    }
  };

  const pauseCampaign = async (id) => {
    try {
      await api.post(`/sms/campaigns/${id}/pause`);
      Swal.fire({ icon: 'info', title: 'Campaign Paused', timer: 1200, showConfirmButton: false });
      reload();
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.response?.data?.error || 'Failed to pause' });
    }
  };

  const deleteCampaign = async (id, name) => {
    const result = await Swal.fire({ title: 'Delete Campaign?', text: `Delete "${name}"?`, icon: 'warning', showCancelButton: true, confirmButtonColor: '#ef4444', confirmButtonText: 'Delete' });
    if (!result.isConfirmed) return;
    try {
      await api.delete(`/sms/campaigns/${id}`);
      Swal.fire({ icon: 'success', title: 'Deleted', timer: 1200, showConfirmButton: false });
      reload();
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.response?.data?.error || 'Failed to delete' });
    }
  };

  const selectedTemplate = templates.find(t => t.id === parseInt(form.templateId));

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div className="rp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>SMS Campaigns</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>{total} campaigns</p>
        </div>
        <button onClick={openCreate} style={styles.primaryBtn}><FiPlus size={18} /> New Campaign</button>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          value={filters.search}
          onChange={e => setFilters({ ...filters, search: e.target.value })}
          placeholder="Search campaigns..."
          style={{ ...styles.input, maxWidth: 240 }}
        />
        <select value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })} style={{ ...styles.input, maxWidth: 180 }}>
          <option value="">All Status</option>
          {Object.keys(statusColors).map(s => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </select>
        {(filters.search || filters.status) && (
          <button onClick={resetFilters} style={styles.secondaryBtn}>Clear Filters</button>
        )}
      </div>

      {showCreate && (
        <div className="rp-modal-overlay" style={styles.modalOverlay} onClick={() => setShowCreate(false)}>
        <div className="rp-modal" style={styles.modal} onClick={e => e.stopPropagation()}>
          <div style={styles.modalHeader}>
            <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#111827' }}>Create Campaign</h3>
            <button onClick={() => setShowCreate(false)} style={{ ...styles.iconBtn, padding: 6, borderRadius: 8, background: '#f3f4f6' }}><FiX size={18} /></button>
          </div>
          <div style={styles.modalBody}>
          <div className="rp-form-grid" style={styles.formGrid}>
            <div style={styles.field}>
              <label style={styles.label}>Campaign Name *</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={styles.input} placeholder="Campaign name" />
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Template (approved only)</label>
              <select value={form.templateId} onChange={e => handleTemplateSelect(e.target.value)} style={styles.input}>
                <option value="">None (custom message)</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Sender ID *</label>
              <select value={form.senderIdId} onChange={e => setForm(f => ({ ...f, senderIdId: e.target.value }))} style={styles.input}>
                <option value="">Select...</option>
                {senderIds.filter(s => s.status === 'approved').map(s => <option key={s.id} value={s.id}>{s.senderId}</option>)}
              </select>
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Route</label>
              <select value={form.routeId} onChange={e => setForm(f => ({ ...f, routeId: e.target.value }))} style={styles.input}>
                <option value="">Auto</option>
                {routes.map(r => <option key={r.id} value={r.id}>{r.name} ({r.routeType})</option>)}
              </select>
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Schedule (optional)</label>
              <input type="datetime-local" value={form.scheduledAt} onChange={e => setForm(f => ({ ...f, scheduledAt: e.target.value }))} style={styles.input} />
            </div>
          </div>

          {(selectedTemplate?.dltContentId || selectedTemplate?.entityId) && (
            <div style={{ display: 'flex', gap: 16, fontSize: 13, color: '#6b7280', marginBottom: 14, padding: '8px 12px', background: '#f9fafb', borderRadius: 8 }}>
              {selectedTemplate.dltContentId && <span>DLT Content ID: <b style={{ fontFamily: 'monospace' }}>{selectedTemplate.dltContentId}</b></span>}
              {selectedTemplate.entityId && <span>Entity ID: <b style={{ fontFamily: 'monospace' }}>{selectedTemplate.entityId}</b></span>}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 14 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, color: '#374151', cursor: 'pointer' }}>
              <input type="checkbox" checked={form.isUnicode} onChange={e => setForm(f => ({ ...f, isUnicode: e.target.checked }))} /> Unicode
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, color: '#374151', cursor: 'pointer' }}>
              <input type="checkbox" checked={form.isPersonalized} onChange={e => togglePersonalized(e.target.checked)} /> Personalized (Excel/CSV upload)
            </label>
          </div>

          <div style={{ ...styles.field, marginBottom: 14 }}>
            <label style={styles.label}>Message *</label>
            <textarea value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))} style={{ ...styles.input, minHeight: 100, resize: 'vertical' }} placeholder="Type your message... use {#name#} style placeholders for personalized campaigns" />
            <div style={{ fontSize: 13, color: '#9ca3af', marginTop: 4 }}>{form.message.length} chars{detectedVars.length > 0 && ` · variables: ${detectedVars.join(', ')}`}</div>
          </div>

          {form.isPersonalized ? (
            <div style={{ ...styles.field, marginBottom: 14 }}>
              <label style={styles.label}>Recipient File (.xlsx, .xls or .csv)</label>
              <div style={{ background: '#f9fafb', border: '2px dashed #d1d5db', borderRadius: 12, padding: 20, textAlign: 'center' }}>
                <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" onChange={e => handleFileUpload(e.target.files[0])} style={{ display: 'none' }} />
                <button type="button" onClick={() => fileRef.current?.click()} style={styles.secondaryBtn}><FiUpload size={14} style={{ marginRight: 6 }} />{uploading ? 'Reading...' : 'Choose File'}</button>
                {uploadRows.length > 0 && <div style={{ marginTop: 10, fontSize: 15, color: '#111827' }}>{uploadRows.length} rows loaded</div>}
              </div>

              {uploadColumns.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <div className="rp-form-grid" style={styles.formGrid}>
                    <div style={styles.field}>
                      <label style={styles.label}>Phone Number Column *</label>
                      <select value={phoneColumn} onChange={e => setPhoneColumn(e.target.value)} style={styles.input}>
                        {uploadColumns.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    {detectedVars.map(v => (
                      <div key={v} style={styles.field}>
                        <label style={styles.label}>Column for {`{#${v}#}`} *</label>
                        <select value={varColumnMap[v] || ''} onChange={e => setVarColumnMap(m => ({ ...m, [v]: e.target.value }))} style={styles.input}>
                          <option value="">Select column...</option>
                          {uploadColumns.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>

                  {phoneColumn && (
                    <div style={{ marginTop: 10, overflow: 'auto', maxHeight: 160, border: '1px solid #e5e7eb', borderRadius: 10 }}>
                      <table style={{ ...styles.table, fontSize: 13 }}>
                        <thead>
                          <tr>
                            <th style={styles.th}>Phone</th>
                            {detectedVars.map(v => <th key={v} style={styles.th}>{v}</th>)}
                            <th style={styles.th}>Preview message</th>
                          </tr>
                        </thead>
                        <tbody>
                          {uploadRows.slice(0, 5).map((r, idx) => (
                            <tr key={idx} style={{ borderBottom: '1px solid #f3f4f6' }}>
                              <td style={styles.td}>{r[phoneColumn]}</td>
                              {detectedVars.map(v => <td key={v} style={styles.td}>{varColumnMap[v] ? r[varColumnMap[v]] : ''}</td>)}
                              <td style={{ ...styles.td, maxWidth: 220 }}>
                                {detectedVars.reduce((msg, v) => msg.split(`{#${v}#}`).join(varColumnMap[v] ? (r[varColumnMap[v]] || '') : `{#${v}#}`), form.message)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <div style={styles.field}>
                <label style={styles.label}>Contact Group</label>
                <select value={form.groupId} onChange={e => setForm(f => ({ ...f, groupId: e.target.value }))} style={styles.input}>
                  <option value="">None (use numbers below)</option>
                  {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
              {!form.groupId && (
                <div style={{ ...styles.field, marginTop: 14, marginBottom: 14 }}>
                  <label style={styles.label}>Numbers (one per line or comma separated)</label>
                  <textarea value={form.numbers} onChange={e => setForm(f => ({ ...f, numbers: e.target.value }))} style={{ ...styles.input, minHeight: 80, resize: 'vertical' }} placeholder="919876543210&#10;919876543211" />
                </div>
              )}
            </>
          )}
          </div>
          <div style={styles.modalFooter}>
            <button onClick={() => setShowCreate(false)} style={styles.secondaryBtn}>Cancel</button>
            <button onClick={createCampaign} disabled={submitting} style={styles.primaryBtn}>{submitting ? 'Creating...' : 'Create Campaign'}</button>
          </div>
        </div>
        </div>
      )}

      <div className="rp-table-wrap" style={styles.tableWrapper}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Name</th>
              <th style={styles.th}>Status</th>
              <th style={styles.th}>Recipients</th>
              <th style={styles.th}>Sent</th>
              <th style={styles.th}>Delivered</th>
              <th style={styles.th}>Failed</th>
              <th style={styles.th}>Date</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map(c => {
              const sc = statusColors[c.status] || statusColors.draft;
              const progress = c.totalRecipients > 0 ? Math.round((c.sentCount / c.totalRecipients) * 100) : 0;
              return (
                <tr key={c.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td style={styles.td}>
                    <span style={{ fontWeight: 500, color: '#111827' }}>{c.name}</span>
                    {c.isPersonalized && <span style={{ marginLeft: 6, padding: '1px 6px', borderRadius: 8, fontSize: 11, fontWeight: 600, background: '#ede9fe', color: '#7c3aed' }}>Personalized</span>}
                    {c.scheduledAt && <div style={{ fontSize: 13, color: '#9ca3af' }}><FiClock size={10} /> Scheduled</div>}
                  </td>
                  <td style={styles.td}>
                    <span style={{ padding: '2px 10px', borderRadius: 12, fontSize: 14, fontWeight: 600, background: sc.bg, color: sc.color }}>{c.status}</span>
                  </td>
                  <td style={styles.td}>{c.totalRecipients || 0}</td>
                  <td style={styles.td}>
                    {c.sentCount || 0}
                    {c.totalRecipients > 0 && <div style={{ width: 60, height: 4, background: '#f3f4f6', borderRadius: 2, marginTop: 4 }}><div style={{ width: `${progress}%`, height: '100%', background: '#3B82F6', borderRadius: 2 }} /></div>}
                  </td>
                  <td style={{ ...styles.td, color: '#059669' }}>{c.deliveredCount || 0}</td>
                  <td style={{ ...styles.td, color: '#ef4444' }}>{c.failedCount || 0}</td>
                  <td style={{ ...styles.td, fontSize: 14, color: '#9ca3af' }}>
                    {new Date(c.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </td>
                  <td style={styles.td}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {(c.status === 'draft' || c.status === 'paused') && (
                        <button onClick={() => startCampaign(c.id)} style={styles.actionBtn} title="Start"><FiPlay size={14} color="#3B82F6" /></button>
                      )}
                      {c.status === 'running' && (
                        <button onClick={() => pauseCampaign(c.id)} style={styles.actionBtn} title="Pause"><FiPause size={14} color="#f59e0b" /></button>
                      )}
                      {c.status !== 'running' && (
                        <button onClick={() => deleteCampaign(c.id, c.name)} style={styles.actionBtn} title="Delete"><FiTrash2 size={14} color="#ef4444" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {campaigns.length === 0 && !loading && (
          <div style={{ padding: 60, textAlign: 'center', color: '#9ca3af' }}>
            <FiNavigation size={36} style={{ opacity: 0.3, marginBottom: 8 }} />
            <p style={{ margin: '0 0 4px', fontWeight: 500, color: '#6b7280' }}>No campaigns yet</p>
            <p style={{ margin: 0, fontSize: 15 }}>{filters.search || filters.status ? 'No campaigns match these filters.' : 'Create your first SMS campaign'}</p>
          </div>
        )}
      </div>

      <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} accent={ACCENT} />
    </div>
  );
};

const styles = {
  primaryBtn: { display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px', background: '#3B82F6', color: '#ffffff', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer', fontSize: 16, boxShadow: '0 2px 8px rgba(59,130,246,0.25)' },
  secondaryBtn: { display: 'flex', alignItems: 'center', padding: '10px 20px', background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16 },
  iconBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 4 },
  modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(4px)' },
  modal: { background: 'white', borderRadius: 16, width: '100%', maxWidth: 760, boxShadow: '0 20px 60px rgba(0,0,0,0.15)', overflow: 'hidden', maxHeight: '90vh', display: 'flex', flexDirection: 'column' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '20px 24px', borderBottom: '1px solid #f3f4f6', flexShrink: 0 },
  modalBody: { padding: '20px 24px', overflow: 'auto', flex: 1 },
  modalFooter: { display: 'flex', justifyContent: 'flex-end', gap: 12, padding: '16px 24px', borderTop: '1px solid #f3f4f6', background: '#f9fafb', flexShrink: 0 },
  formGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 16, marginBottom: 16 },
  field: { marginBottom: 0 },
  label: { display: 'block', marginBottom: 6, fontWeight: 500, color: '#374151', fontSize: 15 },
  input: { width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 10, fontSize: 16, outline: 'none', boxSizing: 'border-box', background: '#f9fafb' },
  tableWrapper: { background: 'white', borderRadius: 14, overflow: 'auto', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: '12px 14px', borderBottom: '2px solid #f3f4f6', fontSize: 13, fontWeight: 600, color: '#9ca3af', background: '#f9fafb', textTransform: 'uppercase', letterSpacing: 0.5 },
  td: { padding: '12px 14px', fontSize: 15, color: '#374151' },
  actionBtn: { background: '#f9fafb', border: '1px solid #e5e7eb', cursor: 'pointer', padding: '6px 8px', borderRadius: 8 },
};

export default SmsCampaigns;
