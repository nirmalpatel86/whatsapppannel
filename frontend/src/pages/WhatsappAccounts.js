import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { getSocket } from '../services/socket';
import alert from '../utils/alert';
import { useAuth } from '../context/AuthContext';
import { FiPlus, FiWifi, FiWifiOff, FiTrash2, FiRefreshCw, FiX, FiSettings, FiCopy } from 'react-icons/fi';

const WhatsappAccounts = () => {
  const { user } = useAuth();
  const providerAccess = user?.whatsappProviderAccess || 'baileys';
  const canUseOfficial = providerAccess === 'official' || providerAccess === 'both';
  const canUseBaileys = providerAccess === 'baileys' || providerAccess === 'both';

  const [accounts, setAccounts] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [provider, setProvider] = useState(canUseBaileys ? 'baileys' : 'meta_cloud');
  const [qrCodes, setQrCodes] = useState({});
  const [loading, setLoading] = useState(true);
  const [setupTarget, setSetupTarget] = useState(null);
  const [setupForm, setSetupForm] = useState({ appId: '', appSecret: '', accessToken: '', wabaId: '', phoneNumberId: '' });
  const [webhookInfo, setWebhookInfo] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [search, setSearch] = useState('');

  const fetchAccounts = useCallback(async () => {
    try {
      const res = await api.get('/whatsapp/accounts', { params: { limit: 1000 } });
      setAccounts(res.data.rows);
    } catch (err) {
      alert.error('Failed to load accounts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAccounts();
    const socket = getSocket();
    if (socket) {
      socket.on('qr', ({ accountId, qr }) => {
        setQrCodes(prev => ({ ...prev, [accountId]: qr }));
      });
      socket.on('connection_update', ({ accountId, status, phone }) => {
        setAccounts(prev => prev.map(a =>
          a.id === accountId ? { ...a, status, phone: phone || a.phone } : a
        ));
        if (status === 'connected') {
          setQrCodes(prev => { const n = { ...prev }; delete n[accountId]; return n; });
          alert.success('WhatsApp connected!');
        }
      });
    }
    return () => {
      if (socket) {
        socket.off('qr');
        socket.off('connection_update');
      }
    };
  }, [fetchAccounts]);

  const createAccount = async () => {
    try {
      const res = await api.post('/whatsapp/accounts', { name, provider });
      alert.success('Account created');
      setShowCreate(false);
      setName('');
      fetchAccounts();
      if (provider === 'meta_cloud') {
        openSetup(res.data.account);
      }
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to create');
    }
  };

  const connectAccount = async (id) => {
    try {
      await api.post(`/whatsapp/accounts/${id}/connect`);
      alert.success('Connecting... scan QR code');
      setAccounts(prev => prev.map(a => a.id === id ? { ...a, status: 'connecting' } : a));
    } catch (err) {
      alert.error(err.response?.data?.error || 'Failed to connect');
    }
  };

  // Per-client isolated model: this client brings their own Meta app + token, entered here.
  const openSetup = async (account) => {
    setSetupTarget(account);
    setSetupForm({ appId: '', appSecret: '', accessToken: '', wabaId: '', phoneNumberId: '' });
    if (!webhookInfo) {
      try {
        const res = await api.get('/whatsapp/meta/webhook-info');
        setWebhookInfo(res.data);
      } catch (err) {
        setWebhookInfo({ error: err.response?.data?.error || 'Webhook not configured on this server yet' });
      }
    }
  };

  const submitSetup = async () => {
    const { appId, accessToken, wabaId, phoneNumberId } = setupForm;
    if (!appId || !accessToken || !wabaId || !phoneNumberId) {
      alert.error('App ID, Access Token, WABA ID and Phone Number ID are required');
      return;
    }
    setConnecting(true);
    try {
      const res = await api.post('/whatsapp/meta/connect', { accountId: setupTarget.id, ...setupForm });
      alert.success('Official WhatsApp connected!');
      if (res.data.warning) alert.error(res.data.warning);
      setSetupTarget(null);
      fetchAccounts();
    } catch (err) {
      alert.error(err.response?.data?.error || err.message || 'Failed to connect official WhatsApp');
    } finally {
      setConnecting(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard?.writeText(text);
    alert.success('Copied');
  };

  const disconnectAccount = async (id) => {
    try {
      await api.post(`/whatsapp/accounts/${id}/disconnect`);
      alert.success('Disconnected');
      fetchAccounts();
    } catch (err) {
      alert.error('Failed to disconnect');
    }
  };

  const deleteAccount = async (id) => {
    if (!window.confirm('Delete this account?')) return;
    try {
      await api.delete(`/whatsapp/accounts/${id}`);
      alert.success('Account deleted');
      fetchAccounts();
    } catch (err) {
      alert.error('Failed to delete');
    }
  };

  const statusConfig = {
    connected: { color: '#10b981', bg: '#ecfdf5', label: 'Connected' },
    connecting: { color: '#f59e0b', bg: '#fffbeb', label: 'Connecting' },
    qr_pending: { color: '#f59e0b', bg: '#fffbeb', label: 'QR Pending' },
    disconnected: { color: '#ef4444', bg: '#fef2f2', label: 'Disconnected' },
  };

  if (loading) return <div style={{ padding: 28, color: '#6b7280' }}>Loading...</div>;

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div className="rp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>WhatsApp Accounts</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>{accounts.length} accounts</p>
        </div>
        <button onClick={() => setShowCreate(true)} style={styles.primaryBtn}>
          <FiPlus size={18} /> Add Account
        </button>
      </div>

      {accounts.length > 5 && (
        <div style={{ marginBottom: 16 }}>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search accounts by name or phone..."
            style={{ width: '100%', maxWidth: 320, padding: '10px 12px', border: '1px solid #e5e7eb', borderRadius: 10, fontSize: 16, outline: 'none', boxSizing: 'border-box', background: '#f9fafb' }}
          />
        </div>
      )}

      {showCreate && (
        <div style={styles.createForm}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontWeight: 600, fontSize: 17, color: '#111827' }}>New Account</span>
            <button onClick={() => setShowCreate(false)} style={styles.iconBtn}><FiX size={16} /></button>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Account name (e.g. Sales)"
              style={styles.input}
            />
            <button onClick={createAccount} style={styles.primaryBtn}>
              {provider === 'meta_cloud' ? 'Create & Set Up' : 'Create'}
            </button>
          </div>
          {canUseOfficial && canUseBaileys && (
            <div style={{ display: 'flex', gap: 16, marginTop: 14 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, color: '#374151', cursor: 'pointer' }}>
                <input type="radio" checked={provider === 'baileys'} onChange={() => setProvider('baileys')} />
                Baileys (scan QR with your phone)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, color: '#374151', cursor: 'pointer' }}>
                <input type="radio" checked={provider === 'meta_cloud'} onChange={() => setProvider('meta_cloud')} />
                Official WhatsApp (your own Meta app)
              </label>
            </div>
          )}
          {canUseOfficial && !canUseBaileys && (
            <p style={{ margin: '12px 0 0', fontSize: 14, color: '#6b7280' }}>
              This connects via Meta's official WhatsApp Cloud API using your own Meta Business app —
              you'll be guided through setting that up next.
            </p>
          )}
        </div>
      )}

      {setupTarget && (
        <div className="rp-modal-overlay" style={styles.modalOverlay} onClick={() => !connecting && setSetupTarget(null)}>
          <div className="rp-modal" style={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#111827' }}>Set Up Official WhatsApp — {setupTarget.name}</h3>
              <button onClick={() => !connecting && setSetupTarget(null)} style={styles.iconBtn}><FiX size={18} /></button>
            </div>
            <div style={styles.modalBody}>
              <p style={{ margin: '0 0 14px', fontSize: 15, color: '#374151', lineHeight: 1.6 }}>
                This number connects through <strong>your own</strong> Meta Business app — fully independent of
                every other client. Nothing you set up here is shared with anyone else.
              </p>

              <details style={{ marginBottom: 16, background: '#f9fafb', borderRadius: 10, padding: '10px 14px', border: '1px solid #e5e7eb' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#111827', fontSize: 15 }}>
                  How to get these values (click to expand)
                </summary>
                <ol style={{ margin: '12px 0 0', paddingLeft: 20, fontSize: 14, color: '#374151', lineHeight: 1.8 }}>
                  <li>Go to <strong>developers.facebook.com</strong> → My Apps → Create App → type "Business". Add the <strong>WhatsApp</strong> product.</li>
                  <li>In the WhatsApp product's <strong>API Setup</strong> page, add your real business phone number and verify it. That page shows your <strong>Phone Number ID</strong> and <strong>WhatsApp Business Account ID (WABA ID)</strong> directly.</li>
                  <li>App Settings → Basic: copy your <strong>App ID</strong> (and App Secret, optional here).</li>
                  <li>In <strong>business.facebook.com/settings → System Users</strong>, create a System User with admin access to this app, and generate a token with <code>whatsapp_business_management</code> + <code>whatsapp_business_messaging</code> permissions, set to never expire. That's your <strong>Access Token</strong>.</li>
                  <li>Still in the app's WhatsApp → Configuration → Webhook settings, paste the Webhook URL and Verify Token shown below, and subscribe to the "messages" field.</li>
                </ol>
              </details>

              {webhookInfo && !webhookInfo.error && (
                <div style={{ marginBottom: 16, padding: '12px 14px', background: '#fffbeb', borderRadius: 10, border: '1px solid #fde68a' }}>
                  <p style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 600, color: '#92400e' }}>Paste these into your app's Webhook config:</p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <code style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{webhookInfo.webhookUrl}</code>
                    <button onClick={() => copyToClipboard(webhookInfo.webhookUrl)} style={styles.copyBtn}><FiCopy size={13} /></button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <code style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{webhookInfo.verifyToken}</code>
                    <button onClick={() => copyToClipboard(webhookInfo.verifyToken)} style={styles.copyBtn}><FiCopy size={13} /></button>
                  </div>
                </div>
              )}
              {webhookInfo?.error && (
                <p style={{ margin: '0 0 16px', fontSize: 14, color: '#ef4444' }}>{webhookInfo.error}</p>
              )}

              <div style={{ display: 'grid', gap: 12 }}>
                <input placeholder="App ID *" value={setupForm.appId} onChange={(e) => setSetupForm({ ...setupForm, appId: e.target.value })} style={styles.input} />
                <input placeholder="App Secret (optional)" value={setupForm.appSecret} onChange={(e) => setSetupForm({ ...setupForm, appSecret: e.target.value })} style={styles.input} />
                <input placeholder="Access Token *" value={setupForm.accessToken} onChange={(e) => setSetupForm({ ...setupForm, accessToken: e.target.value })} style={styles.input} />
                <input placeholder="WABA ID *" value={setupForm.wabaId} onChange={(e) => setSetupForm({ ...setupForm, wabaId: e.target.value })} style={styles.input} />
                <input placeholder="Phone Number ID *" value={setupForm.phoneNumberId} onChange={(e) => setSetupForm({ ...setupForm, phoneNumberId: e.target.value })} style={styles.input} />
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button onClick={() => setSetupTarget(null)} style={styles.secondaryBtn} disabled={connecting}>Cancel</button>
              <button onClick={submitSetup} style={styles.primaryBtn} disabled={connecting}>
                {connecting ? 'Connecting...' : 'Connect'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fill, minmax(min(350px, 100%), 1fr))' }}>
        {accounts.filter(a => !search || a.name?.toLowerCase().includes(search.toLowerCase()) || a.phone?.includes(search)).map(account => {
          const sc = statusConfig[account.status] || statusConfig.disconnected;
          return (
            <div key={account.id} style={styles.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 600, color: '#111827' }}>{account.name}</h3>
                  <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>
                    {account.phone || 'Not connected'}
                  </p>
                  <span style={{ fontSize: 13, color: '#9ca3af' }}>
                    {account.provider === 'meta_cloud' ? 'Official WhatsApp (Cloud API)' : 'Baileys (QR scan)'}
                  </span>
                </div>
                <span style={{
                  padding: '4px 12px', borderRadius: 20, fontSize: 14, fontWeight: 600,
                  background: sc.bg, color: sc.color,
                }}>
                  {sc.label}
                </span>
              </div>

              {qrCodes[account.id] && (
                <div style={{ textAlign: 'center', margin: '16px 0', padding: 20, background: '#f9fafb', borderRadius: 12, border: '1px solid #e5e7eb' }}>
                  <p style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 600, color: '#111827' }}>Scan QR Code</p>
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(qrCodes[account.id])}`}
                    alt="QR Code"
                    style={{ width: 200, height: 200 }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                {account.provider === 'meta_cloud' ? (
                  account.status !== 'connected' && (
                    <button onClick={() => openSetup(account)} style={{ ...styles.actionBtn, color: '#10b981' }}>
                      <FiSettings size={14} /> Set Up Official WhatsApp
                    </button>
                  )
                ) : (
                  <>
                    {account.status === 'disconnected' && (
                      <button onClick={() => connectAccount(account.id)} style={{ ...styles.actionBtn, color: '#10b981' }}>
                        <FiWifi size={14} /> Connect
                      </button>
                    )}
                    {(account.status === 'connecting' || account.status === 'qr_pending') && (
                      <button onClick={() => connectAccount(account.id)} style={{ ...styles.actionBtn, color: '#f59e0b' }}>
                        <FiRefreshCw size={14} /> Retry
                      </button>
                    )}
                  </>
                )}
                {account.status === 'connected' && (
                  <button onClick={() => disconnectAccount(account.id)} style={{ ...styles.actionBtn, color: '#ef4444' }}>
                    <FiWifiOff size={14} /> Disconnect
                  </button>
                )}
                {account.provider === 'meta_cloud' && account.status === 'connected' && (
                  <button onClick={() => openSetup(account)} style={styles.actionBtn} title="Update Meta credentials">
                    <FiSettings size={14} /> Credentials
                  </button>
                )}
                <button onClick={() => deleteAccount(account.id)} style={{ ...styles.actionBtn, color: '#ef4444' }}>
                  <FiTrash2 size={14} /> Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {accounts.length === 0 && !showCreate && (
        <div style={{ textAlign: 'center', padding: 60, color: '#6b7280' }}>
          <FiSmartphone size={48} style={{ opacity: 0.3, marginBottom: 12 }} />
          <h3 style={{ margin: '0 0 8px', color: '#6b7280' }}>No accounts yet</h3>
          <p style={{ margin: 0, fontSize: 16 }}>Add a WhatsApp account to get started.</p>
        </div>
      )}
    </div>
  );
};

const FiSmartphone = ({ size, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={style}>
    <rect x="5" y="2" width="14" height="20" rx="2" ry="2" /><line x1="12" y1="18" x2="12.01" y2="18" />
  </svg>
);

const styles = {
  primaryBtn: {
    display: 'flex', alignItems: 'center', gap: 6, padding: '10px 20px',
    background: '#e8b931', color: '#111827', border: 'none', borderRadius: 10,
    fontWeight: 600, cursor: 'pointer', fontSize: 16,
    boxShadow: '0 2px 8px rgba(232,185,49,0.25)',
  },
  iconBtn: { background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', padding: 4 },
  createForm: {
    padding: 20, background: 'white', borderRadius: 14, marginBottom: 20,
    boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb',
  },
  input: {
    flex: 1, padding: '10px 12px', border: '1px solid #e5e7eb',
    borderRadius: 10, fontSize: 16, outline: 'none', background: '#f9fafb',
  },
  card: {
    background: 'white', borderRadius: 14, padding: 20,
    boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb',
  },
  actionBtn: {
    display: 'flex', alignItems: 'center', gap: 4, padding: '7px 14px',
    background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8,
    cursor: 'pointer', fontSize: 15, fontWeight: 500,
  },
  modalOverlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
    backdropFilter: 'blur(4px)',
  },
  modal: {
    background: 'white', borderRadius: 16, width: '100%', maxWidth: 560,
    maxHeight: '90vh', overflowY: 'auto',
    boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
  },
  modalHeader: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
    padding: '20px 24px', borderBottom: '1px solid #f3f4f6', position: 'sticky', top: 0, background: 'white',
  },
  modalBody: { padding: '20px 24px' },
  modalFooter: {
    display: 'flex', justifyContent: 'flex-end', gap: 12,
    padding: '16px 24px', borderTop: '1px solid #f3f4f6', background: '#f9fafb',
  },
  secondaryBtn: {
    padding: '10px 20px', background: '#f3f4f6', color: '#374151',
    border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 16,
  },
  copyBtn: {
    background: 'white', border: '1px solid #e5e7eb', borderRadius: 6,
    padding: '4px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center',
  },
};

export default WhatsappAccounts;
