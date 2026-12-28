import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import alert from '../utils/alert';
import { FiPlus, FiPlay, FiPause, FiTrash2, FiUsers, FiX, FiFileText, FiDownload } from 'react-icons/fi';
import usePaginatedList from '../hooks/usePaginatedList';
import Pagination from '../components/Pagination';

const ACCENT = '#e8b931';

const Campaigns = () => {
  const [accounts, setAccounts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: '', whatsappAccountId: '', type: 'text',
    messageBody: '', templateName: '', templateLanguage: '',
    recipients: '', scheduledAt: '', delayBetweenMessages: 3000,
    selectedGroupIds: [],
  });

  const fetchCampaignsPage = useCallback(async (params) => {
    const res = await api.get('/campaigns', { params });
    return res.data;
  }, []);

  const {
    rows: campaigns, total, totalPages, page, setPage, limit,
    filters, setFilters, resetFilters, loading, reload,
  } = usePaginatedList(fetchCampaignsPage, { initialFilters: { search: '', status: '' } });

  const fetchPickerData = useCallback(async () => {
    try {
      const [accRes, contRes, grpRes, tplRes] = await Promise.all([
        api.get('/whatsapp/accounts', { params: { limit: 1000 } }),
        api.get('/contacts?limit=1000'),
        api.get('/groups', { params: { limit: 1000 } }),
        api.get('/templates', { params: { limit: 1000 } }),
      ]);
      setAccounts(accRes.data.rows.filter(a => a.status === 'connected'));
      setContacts(contRes.data.contacts);
      setGroups(grpRes.data.rows);
      setTemplates(tplRes.data.rows || []);
    } catch (err) {
      alert.error('Failed to load data');
    }
  }, []);

  useEffect(() => { fetchPickerData(); }, [fetchPickerData]);

  useEffect(() => {
    if (accounts.length === 1 && !form.whatsappAccountId) {
      setForm(f => ({ ...f, whatsappAccountId: String(accounts[0].id) }));
    }
  }, [accounts, form.whatsappAccountId]);

  const selectedAccount = accounts.find(a => String(a.id) === String(form.whatsappAccountId));
  const isOfficialAccount = selectedAccount?.provider === 'meta_cloud';
  // Official numbers can only send pre-approved templates (Meta blocks free-form campaign
  // blasts outside the 24h window) — see campaignController.js runCampaign/start for the
  // matching server-side enforcement.
  const approvedTemplatesForAccount = templates.filter(
    t => t.status === 'approved' && String(t.whatsappAccountId) === String(form.whatsappAccountId)
  );

  const createCampaign = async () => {
    if (!form.name || !form.whatsappAccountId) {
      alert.error('Fill required fields');
      return;
    }
    if (isOfficialAccount && !form.templateName) {
      alert.error('Pick an approved template — official numbers cannot send free-form campaign messages');
      return;
    }
    if (!isOfficialAccount && !form.messageBody) {
      alert.error('Fill required fields');
      return;
    }
    const recipients = form.recipients
      .split('\n')
      .map(r => r.trim())
      .filter(r => r);
    if (recipients.length === 0 && form.selectedGroupIds.length === 0) {
      alert.error('Add recipients or select a group');
      return;
    }
    try {
      await api.post('/campaigns', {
        name: form.name,
        whatsappAccountId: form.whatsappAccountId,
        type: isOfficialAccount ? 'template' : form.type,
        messageBody: form.messageBody,
        templateName: form.templateName,
        templateLanguage: form.templateLanguage,
        recipients,
        groupIds: form.selectedGroupIds,
        scheduledAt: form.scheduledAt || undefined,
        delayBetweenMessages: parseInt(form.delayBetweenMessages),
      });
      alert.success('Campaign created');
      setShowCreate(false);
      setForm({ name: '', whatsappAccountId: '', type: 'text', messageBody: '', templateName: '', templateLanguage: '', recipients: '', scheduledAt: '', delayBetweenMessages: 3000, selectedGroupIds: [] });
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to create');
    }
  };

  const startCampaign = async (id) => {
    try {
      await api.post(`/campaigns/${id}/start`);
      alert.success('Campaign started');
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to start');
    }
  };

  const pauseCampaign = async (id) => {
    try {
      await api.post(`/campaigns/${id}/pause`);
      alert.success('Campaign paused');
      reload();
    } catch (err) {
      alert.error('Failed to pause');
    }
  };

  const exportCsv = async (id) => {
    try {
      const res = await api.get(`/campaigns/${id}/export`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.download = `campaign-${id}-report.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert.error('Failed to export report');
    }
  };

  const deleteCampaign = async (id) => {
    if (!window.confirm('Delete this campaign?')) return;
    try {
      await api.delete(`/campaigns/${id}`);
      alert.success('Campaign deleted');
      reload();
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to delete');
    }
  };

  const statusColors = {
    draft: '#6b7280', scheduled: '#3b82f6', running: '#f59e0b',
    paused: '#8b5cf6', completed: '#22c55e', failed: '#ef4444',
  };

  const addAllContacts = () => {
    const phones = contacts.map(c => c.phone).join('\n');
    setForm(f => ({ ...f, recipients: phones }));
  };

  const toggleGroup = (groupId) => {
    setForm(f => ({
      ...f,
      selectedGroupIds: f.selectedGroupIds.includes(groupId)
        ? f.selectedGroupIds.filter(id => id !== groupId)
        : [...f.selectedGroupIds, groupId],
    }));
  };

  const selectedGroupCount = form.selectedGroupIds.reduce((acc, gid) => {
    const g = groups.find(gr => gr.id === gid);
    return acc + (g?.memberCount || 0);
  }, 0);

  if (loading && campaigns.length === 0) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div className="rp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>Campaigns</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>{total} campaigns</p>
        </div>
        <button onClick={() => setShowCreate(true)} style={styles.primaryBtn}>
          <FiPlus size={18} /> New Campaign
        </button>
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
        <div style={styles.createPanel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#111827' }}>Create Campaign</h3>
            <button onClick={() => setShowCreate(false)} style={styles.iconBtn}><FiX size={18} /></button>
          </div>

          <div className="rp-form-grid" style={styles.formGrid}>
            <div style={styles.field}>
              <label style={styles.label}>Campaign Name *</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={styles.input} placeholder="e.g. Diwali Sale" />
            </div>
            <div style={styles.field}>
              <label style={styles.label}>WhatsApp Account *</label>
              <select value={form.whatsappAccountId} onChange={(e) => setForm({ ...form, whatsappAccountId: e.target.value })} style={styles.input}>
                <option value="">Select account</option>
                {accounts.map(a => <option key={a.id} value={a.id}>{a.name} ({a.phone})</option>)}
              </select>
            </div>
            {!isOfficialAccount && (
              <div style={styles.field}>
                <label style={styles.label}>Message Type</label>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} style={styles.input}>
                  <option value="text">Text</option>
                  <option value="image">Image</option>
                  <option value="template">Template</option>
                </select>
              </div>
            )}
            <div style={styles.field}>
              <label style={styles.label}>Delay (ms between messages)</label>
              <input type="number" value={form.delayBetweenMessages} onChange={(e) => setForm({ ...form, delayBetweenMessages: e.target.value })} style={styles.input} />
            </div>
          </div>

          {isOfficialAccount ? (
            <div style={styles.field}>
              <label style={styles.label}><FiFileText size={14} style={{ marginRight: 4 }} /> Approved Template *</label>
              <p style={{ margin: '0 0 8px', fontSize: 14, color: '#6b7280' }}>
                This is an official WhatsApp number — Meta only allows pre-approved templates for campaigns.
              </p>
              {approvedTemplatesForAccount.length === 0 ? (
                <p style={{ margin: 0, fontSize: 15, color: '#ef4444' }}>
                  No approved templates for this account yet. Submit one on the Templates page and wait for Meta's approval.
                </p>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {approvedTemplatesForAccount.map(tpl => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setForm(f => ({
                        ...f,
                        messageBody: tpl.body,
                        templateName: tpl.name,
                        templateLanguage: tpl.language,
                      }))}
                      style={{
                        padding: '8px 14px', borderRadius: 8, fontSize: 15, cursor: 'pointer',
                        border: form.templateName === tpl.name ? '2px solid #e8b931' : '1px solid #e5e7eb',
                        background: form.templateName === tpl.name ? '#e8b93115' : '#f9fafb',
                        color: '#111827', fontWeight: form.templateName === tpl.name ? 600 : 400,
                      }}
                    >
                      {tpl.name}
                      <span style={{ fontSize: 13, color: '#9ca3af', marginLeft: 6 }}>{tpl.category}</span>
                    </button>
                  ))}
                </div>
              )}
              {form.messageBody && (
                <div style={{ fontSize: 16, background: '#f9fafb', padding: 12, borderRadius: 10, marginTop: 10, color: '#374151', border: '1px solid #f3f4f6' }}>
                  {form.messageBody}
                </div>
              )}
            </div>
          ) : (
            <>
              {templates.length > 0 && (
                <div style={styles.field}>
                  <label style={styles.label}><FiFileText size={14} style={{ marginRight: 4 }} /> Use Template</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {templates.map(tpl => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setForm(f => ({
                          ...f,
                          type: 'template',
                          messageBody: tpl.body,
                          templateName: tpl.name,
                          templateLanguage: tpl.language,
                        }))}
                        style={{
                          padding: '8px 14px', borderRadius: 8, fontSize: 15, cursor: 'pointer',
                          border: form.templateName === tpl.name ? '2px solid #e8b931' : '1px solid #e5e7eb',
                          background: form.templateName === tpl.name ? '#e8b93115' : '#f9fafb',
                          color: '#111827', fontWeight: form.templateName === tpl.name ? 600 : 400,
                        }}
                      >
                        {tpl.name}
                        <span style={{ fontSize: 13, color: '#9ca3af', marginLeft: 6 }}>{tpl.category}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div style={styles.field}>
                <label style={styles.label}>Message Body *</label>
                <textarea value={form.messageBody} onChange={(e) => setForm({ ...form, messageBody: e.target.value })} style={{ ...styles.input, minHeight: 100, resize: 'vertical' }} placeholder="Type your message here or select a template above..." />
              </div>
            </>
          )}

          {groups.length > 0 && (
            <div style={styles.field}>
              <label style={styles.label}>
                <FiUsers size={14} style={{ marginRight: 4 }} />
                Select Groups ({form.selectedGroupIds.length} selected, ~{selectedGroupCount} contacts)
              </label>
              <div style={styles.groupGrid}>
                {groups.map(g => (
                  <div
                    key={g.id}
                    onClick={() => toggleGroup(g.id)}
                    style={{
                      ...styles.groupChip,
                      borderColor: form.selectedGroupIds.includes(g.id) ? '#e8b931' : '#e5e7eb',
                      background: form.selectedGroupIds.includes(g.id) ? '#e8b93115' : 'white',
                    }}
                  >
                    <div style={styles.groupChipIcon}><FiUsers size={14} /></div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 15, color: '#111827' }}>{g.name}</div>
                      <div style={{ fontSize: 13, color: '#9ca3af' }}>{g.memberCount} contacts</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={styles.field}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label style={styles.label}>Additional Recipients (one phone per line)</label>
              {contacts.length > 0 && (
                <button onClick={addAllContacts} style={styles.linkBtn}>Add all contacts ({contacts.length})</button>
              )}
            </div>
            <textarea
              value={form.recipients}
              onChange={(e) => setForm({ ...form, recipients: e.target.value })}
              style={{ ...styles.input, minHeight: 80, resize: 'vertical' }}
              placeholder="919876543210&#10;919876543211"
            />
          </div>

          <div style={styles.field}>
            <label style={styles.label}>Schedule (optional)</label>
            <input type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} style={styles.input} />
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button onClick={createCampaign} style={styles.primaryBtn}>Create Campaign</button>
            <button onClick={() => setShowCreate(false)} style={styles.secondaryBtn}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {campaigns.map(campaign => (
          <div key={campaign.id} style={styles.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 600, color: '#111827' }}>{campaign.name}</h3>
                <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>
                  {campaign.WhatsappAccount?.name || 'N/A'} · {campaign.type} · {campaign.totalRecipients} recipients
                </p>
              </div>
              <span style={{
                padding: '4px 12px', borderRadius: 20, fontSize: 14, fontWeight: 600,
                background: (statusColors[campaign.status] || '#6b7280') + '15',
                color: statusColors[campaign.status] || '#6b7280',
              }}>
                {campaign.status}
              </span>
            </div>

            {(campaign.status === 'running' || campaign.status === 'completed' || campaign.status === 'paused') && (
              <div style={{ marginTop: 14 }}>
                <div style={{ display: 'flex', gap: 24, fontSize: 15, color: '#6b7280' }}>
                  <span>Sent: <strong style={{ color: '#22c55e' }}>{campaign.sentCount}</strong></span>
                  <span>Failed: <strong style={{ color: '#ef4444' }}>{campaign.failedCount}</strong></span>
                  <span>Remaining: <strong>{campaign.totalRecipients - campaign.sentCount - campaign.failedCount}</strong></span>
                </div>
                <div style={styles.progressBar}>
                  <div style={{
                    width: `${campaign.totalRecipients ? (campaign.sentCount / campaign.totalRecipients) * 100 : 0}%`,
                    height: '100%', background: 'linear-gradient(90deg, #e8b931, #d4a017)', borderRadius: 4,
                    transition: 'width 0.5s',
                  }} />
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              {['draft', 'scheduled', 'paused'].includes(campaign.status) && (
                <button onClick={() => startCampaign(campaign.id)} style={{ ...styles.actionBtn, color: '#22c55e' }}>
                  <FiPlay size={14} /> Start
                </button>
              )}
              {campaign.status === 'running' && (
                <button onClick={() => pauseCampaign(campaign.id)} style={{ ...styles.actionBtn, color: '#f59e0b' }}>
                  <FiPause size={14} /> Pause
                </button>
              )}
              {campaign.totalRecipients > 0 && (
                <button onClick={() => exportCsv(campaign.id)} style={{ ...styles.actionBtn, color: '#3B82F6' }}>
                  <FiDownload size={14} /> Export CSV
                </button>
              )}
              {campaign.status !== 'running' && (
                <button onClick={() => deleteCampaign(campaign.id)} style={{ ...styles.actionBtn, color: '#ef4444' }}>
                  <FiTrash2 size={14} /> Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {campaigns.length === 0 && !showCreate && (
        <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>
          <FiPlus size={40} style={{ opacity: 0.3, marginBottom: 8 }} />
          <h3 style={{ color: '#6b7280', margin: '0 0 8px' }}>No campaigns yet</h3>
          <p style={{ margin: 0, fontSize: 16 }}>{filters.search || filters.status ? 'No campaigns match these filters.' : 'Create a campaign to send bulk messages.'}</p>
        </div>
      )}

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
  linkBtn: {
    background: 'none', border: 'none', color: '#e8b931',
    cursor: 'pointer', fontSize: 15, fontWeight: 600,
  },
  iconBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 4 },
  createPanel: {
    background: 'white', borderRadius: 14, padding: 24, marginBottom: 24,
    boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb',
  },
  formGrid: {
    display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(250px, 100%), 1fr))', gap: 16, marginBottom: 16,
  },
  field: { marginBottom: 14 },
  label: { display: 'flex', alignItems: 'center', marginBottom: 6, fontWeight: 500, color: '#374151', fontSize: 15 },
  input: {
    width: '100%', padding: '10px 12px', border: '1px solid #e5e7eb',
    borderRadius: 10, fontSize: 16, outline: 'none', boxSizing: 'border-box', background: '#f9fafb',
  },
  groupGrid: {
    display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8,
  },
  groupChip: {
    display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
    border: '2px solid #e5e7eb', borderRadius: 10, cursor: 'pointer',
    transition: 'border-color 0.2s, background 0.2s',
  },
  groupChipIcon: {
    width: 32, height: 32, borderRadius: 8, background: '#e8b931',
    color: '#111827', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  card: {
    background: 'white', borderRadius: 14, padding: 20,
    boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb',
  },
  actionBtn: {
    display: 'flex', alignItems: 'center', gap: 4, padding: '6px 14px',
    background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8,
    cursor: 'pointer', fontSize: 15, fontWeight: 500,
  },
  progressBar: {
    marginTop: 8, height: 6, background: '#f3f4f6', borderRadius: 4, overflow: 'hidden',
  },
};

export default Campaigns;
