import { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import alert from '../../utils/alert';
import { FiPlus, FiX, FiSend, FiNavigation, FiEye, FiMousePointer, FiTrash2 } from 'react-icons/fi';
import usePaginatedList from '../../hooks/usePaginatedList';
import Pagination from '../../components/Pagination';
import RichTextEditor from '../../components/RichTextEditor';

const ACCENT = '#3B82F6';

const statusColors = {
  draft: '#6b7280', scheduled: '#3b82f6', sending: '#f97316',
  sent: '#10b981', paused: '#eab308', failed: '#ef4444', cancelled: '#9ca3af',
};

const BmCampaigns = () => {
  const [senders, setSenders] = useState([]);
  const [senderGroups, setSenderGroups] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [groups, setGroups] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: '', senderId: '', senderGroupId: '', templateId: '', contactGroupId: '',
    subject: '', body: '', campaignType: 'immediate', scheduledAt: '',
  });

  const fetchCampaigns = useCallback(async (params) => {
    const res = await api.get('/bulkmail/campaigns', { params });
    return res.data;
  }, []);

  const {
    rows: campaigns, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchCampaigns, { initialFilters: { search: '', status: '' } });

  useEffect(() => {
    if (showCreate) {
      Promise.all([
        api.get('/bulkmail/senders', { params: { limit: 1000 } }),
        api.get('/bulkmail/sender-groups'),
        api.get('/bulkmail/templates', { params: { limit: 1000 } }),
        api.get('/bulkmail/contact-groups', { params: { limit: 1000 } }),
      ]).then(([s, sg, t, g]) => {
        setSenders(s.data.rows || []);
        setSenderGroups(sg.data.groups || []);
        setTemplates(t.data.rows || []);
        setGroups(g.data.rows || []);
      }).catch(() => {});
    }
  }, [showCreate]);

  const handleTemplateSelect = (id) => {
    setForm(f => ({ ...f, templateId: id }));
    if (id) {
      const tpl = templates.find(t => t.id === parseInt(id));
      if (tpl) setForm(f => ({ ...f, templateId: id, subject: tpl.subject || '', body: tpl.body || '' }));
    }
  };

  const createCampaign = async () => {
    if (!form.name.trim()) { alert.error('Campaign name is required'); return; }
    if (!form.subject.trim()) { alert.error('Subject is required'); return; }
    if (!form.contactGroupId) { alert.error('Select a contact group'); return; }
    if (!form.senderId) { alert.error('Select a sender'); return; }
    if (form.campaignType === 'scheduled' && !form.scheduledAt) { alert.error('Pick a schedule date & time'); return; }
    try {
      const res = await api.post('/bulkmail/campaigns', {
        name: form.name,
        senderId: form.senderId ? parseInt(form.senderId) : undefined,
        senderGroupId: form.senderGroupId ? parseInt(form.senderGroupId) : undefined,
        templateId: form.templateId ? parseInt(form.templateId) : undefined,
        contactGroupId: parseInt(form.contactGroupId),
        subject: form.subject,
        body: form.body,
        campaignType: form.campaignType,
        scheduledAt: form.campaignType === 'scheduled' ? form.scheduledAt : undefined,
      });

      if (form.campaignType === 'immediate') {
        try {
          await api.post(`/bulkmail/campaigns/${res.data.campaign.id}/start`);
          alert.success('Campaign created and sending started');
        } catch (startErr) {
          alert.error(startErr.response?.data?.error || 'Campaign saved as draft, but sending failed to start');
        }
      } else {
        alert.success('Campaign scheduled');
      }

      setShowCreate(false);
      setForm({ name: '', senderId: '', senderGroupId: '', templateId: '', contactGroupId: '', subject: '', body: '', campaignType: 'immediate', scheduledAt: '' });
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to create campaign');
    }
  };

  const deleteCampaign = async (id) => {
    if (!window.confirm('Delete this campaign?')) return;
    try {
      await api.delete(`/bulkmail/campaigns/${id}`);
      alert.success('Campaign deleted');
      reload();
    } catch { alert.error('Failed to delete'); }
  };

  if (loading && campaigns.length === 0) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div className="rp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>Email Campaigns</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>{total} campaigns</p>
        </div>
        <button onClick={() => setShowCreate(true)} style={styles.primaryBtn}><FiPlus size={18} /> New Campaign</button>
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
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={styles.input} placeholder="e.g. November Newsletter" />
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Sender *</label>
              <select value={form.senderId} onChange={e => setForm({ ...form, senderId: e.target.value })} style={styles.input}>
                <option value="">Select sender</option>
                {senders.map(s => <option key={s.id} value={s.id}>{s.name} &lt;{s.email}&gt;</option>)}
              </select>
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Sender Group (rotation)</label>
              <select value={form.senderGroupId} onChange={e => setForm({ ...form, senderGroupId: e.target.value })} style={styles.input}>
                <option value="">None</option>
                {senderGroups.map(sg => <option key={sg.id} value={sg.id}>{sg.name}</option>)}
              </select>
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Template</label>
              <select value={form.templateId} onChange={e => handleTemplateSelect(e.target.value)} style={styles.input}>
                <option value="">No template</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div style={styles.field}>
              <label style={styles.label}>Type</label>
              <select value={form.campaignType} onChange={e => setForm({ ...form, campaignType: e.target.value })} style={styles.input}>
                <option value="immediate">Send Now</option>
                <option value="scheduled">Scheduled</option>
              </select>
            </div>
            {form.campaignType === 'scheduled' && (
              <div style={styles.field}>
                <label style={styles.label}>Schedule Date & Time</label>
                <input type="datetime-local" value={form.scheduledAt} onChange={e => setForm({ ...form, scheduledAt: e.target.value })} style={styles.input} />
              </div>
            )}
          </div>
          <div style={{ ...styles.field, marginBottom: 16 }}>
            <label style={styles.label}>Contact Group *</label>
            <select value={form.contactGroupId} onChange={e => setForm({ ...form, contactGroupId: e.target.value })} style={styles.input}>
              <option value="">Select a contact group</option>
              {groups.map(g => <option key={g.id} value={g.id}>{g.name} ({g.memberCount || 0} contacts)</option>)}
            </select>
          </div>
          <div style={styles.field}>
            <label style={styles.label}>Subject *</label>
            <input value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} style={styles.input} placeholder="Email subject line" />
          </div>
          <div style={styles.field}>
            <label style={styles.label}>Body</label>
            <RichTextEditor value={form.body} onChange={html => setForm({ ...form, body: html })} placeholder="Write your email..." minHeight={180} />
          </div>
          </div>
          <div style={styles.modalFooter}>
            <button onClick={() => setShowCreate(false)} style={styles.secondaryBtn}>Cancel</button>
            <button onClick={createCampaign} style={styles.primaryBtn}><FiSend size={16} /> Create & Send</button>
          </div>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gap: 12 }}>
        {campaigns.map(c => (
          <div key={c.id} style={styles.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={styles.campaignIcon}><FiNavigation size={18} /></div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 17, color: '#111827' }}>{c.name}</div>
                  <div style={{ fontSize: 14, color: '#9ca3af' }}>{c.subject}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{
                  padding: '4px 10px', borderRadius: 12, fontSize: 14, fontWeight: 600,
                  background: (statusColors[c.status] || '#6b7280') + '15',
                  color: statusColors[c.status] || '#6b7280',
                }}>{c.status}</span>
                {(c.status === 'draft' || c.status === 'cancelled') && (
                  <button onClick={() => deleteCampaign(c.id)} style={styles.delBtn}><FiTrash2 size={14} /></button>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 20, marginTop: 12, fontSize: 15 }}>
              <span style={{ color: '#6b7280' }}>Sent: <strong style={{ color: '#374151' }}>{c.totalSent || 0}</strong></span>
              <span style={{ color: '#6b7280' }}><FiEye size={12} style={{ marginRight: 2 }} /> Opens: <strong style={{ color: '#3b82f6' }}>{c.openCount || 0}</strong></span>
              <span style={{ color: '#6b7280' }}><FiMousePointer size={12} style={{ marginRight: 2 }} /> Clicks: <strong style={{ color: '#8b5cf6' }}>{c.clickCount || 0}</strong></span>
              <span style={{ color: '#6b7280' }}>Bounced: <strong style={{ color: ACCENT }}>{c.bounceCount || 0}</strong></span>
              <span style={{ color: '#9ca3af', fontSize: 14 }}>{c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : ''}</span>
            </div>
          </div>
        ))}
      </div>

      {total === 0 && !showCreate && (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>
          <FiNavigation size={48} style={{ opacity: 0.3, marginBottom: 12 }} />
          <h3 style={{ color: '#6b7280', margin: '0 0 8px' }}>No campaigns yet</h3>
          <p style={{ margin: 0, fontSize: 16 }}>
            {filters.search || filters.status ? 'No campaigns match these filters.' : 'Create your first email campaign to get started.'}
          </p>
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} accent={ACCENT} />
    </div>
  );
};

const styles = {
  primaryBtn: {
    display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px',
    background: ACCENT, color: '#ffffff', border: 'none', borderRadius: 10,
    fontWeight: 600, cursor: 'pointer', fontSize: 16, boxShadow: '0 2px 8px rgba(59,130,246,0.25)',
  },
  secondaryBtn: {
    padding: '10px 20px', background: '#f3f4f6', color: '#374151',
    border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16,
  },
  iconBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 4 },
  createPanel: {
    background: 'white', borderRadius: 14, padding: 24, marginBottom: 24,
    boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb',
  },
  formGrid: {
    display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 16,
  },
  field: { marginBottom: 0 },
  label: { display: 'block', marginBottom: 6, fontWeight: 500, color: '#374151', fontSize: 15 },
  input: {
    width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb',
    borderRadius: 10, fontSize: 16, outline: 'none', boxSizing: 'border-box', background: '#f9fafb',
  },
  card: {
    background: 'white', borderRadius: 14, padding: 20,
    boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb',
  },
  campaignIcon: {
    width: 42, height: 42, borderRadius: 10, background: `${ACCENT}12`,
    color: ACCENT, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  delBtn: {
    background: '#fef2f2', border: '1px solid #fecaca', cursor: 'pointer', color: '#ef4444',
    padding: '6px 8px', borderRadius: 8,
  },
  modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(4px)' },
  modal: { background: 'white', borderRadius: 16, width: '100%', maxWidth: 680, boxShadow: '0 20px 60px rgba(0,0,0,0.15)', overflow: 'hidden', maxHeight: '90vh', display: 'flex', flexDirection: 'column' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '20px 24px', borderBottom: '1px solid #f3f4f6', flexShrink: 0 },
  modalBody: { padding: '20px 24px', overflow: 'auto', flex: 1 },
  modalFooter: { display: 'flex', justifyContent: 'flex-end', gap: 12, padding: '16px 24px', borderTop: '1px solid #f3f4f6', background: '#f9fafb', flexShrink: 0 },
};

export default BmCampaigns;
