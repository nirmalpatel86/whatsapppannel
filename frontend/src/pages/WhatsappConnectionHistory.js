import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import alert from '../utils/alert';
import { FiActivity } from 'react-icons/fi';

const connectionEventColors = {
  connected: { bg: '#d1fae5', color: '#065f46' },
  disconnected: { bg: '#fee2e2', color: '#991b1b' },
  qr_pending: { bg: '#fef3c7', color: '#92400e' },
  connecting: { bg: '#dbeafe', color: '#1d4ed8' },
};

const WhatsappConnectionHistory = () => {
  const [accounts, setAccounts] = useState([]);
  const [connLogs, setConnLogs] = useState([]);
  const [connAccountFilter, setConnAccountFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchAccounts = useCallback(async () => {
    try {
      const res = await api.get('/whatsapp/accounts', { params: { limit: 1000 } });
      setAccounts(res.data.rows || []);
    } catch { /* ignore */ }
  }, []);

  const fetchConnections = useCallback(async () => {
    setLoading(true);
    try {
      const params = { limit: 50 };
      if (connAccountFilter) params.whatsappAccountId = connAccountFilter;
      const res = await api.get('/whatsapp/reports/connections', { params });
      setConnLogs(res.data.logs || []);
    } catch { alert.error('Failed to load connection history'); }
    finally { setLoading(false); }
  }, [connAccountFilter]);

  useEffect(() => { fetchAccounts(); }, [fetchAccounts]);
  useEffect(() => { fetchConnections(); }, [fetchConnections]);

  return (
    <div className="rp-page" style={{ padding: '24px 28px' }}>
      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: '0 0 4px', color: '#111827', fontSize: 24, fontWeight: 700 }}>Connection History</h2>
        <p style={{ margin: 0, fontSize: 15, color: '#6b7280' }}>Connect/disconnect/QR events for your WhatsApp accounts (last 30 days).</p>
      </div>

      <div style={styles.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: '#111827' }}>Events</h3>
          <select value={connAccountFilter} onChange={e => setConnAccountFilter(e.target.value)} style={styles.filterInput}>
            <option value="">All Accounts</option>
            {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <div className="rp-table-wrap" style={{ overflowX: 'auto' }}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Account</th>
                <th style={styles.th}>Event</th>
                <th style={styles.th}>Phone</th>
                <th style={styles.th}>Time</th>
              </tr>
            </thead>
            <tbody>
              {connLogs.map(l => {
                const cc = connectionEventColors[l.event] || connectionEventColors.connecting;
                return (
                  <tr key={l.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                    <td style={styles.td}>{l.WhatsappAccount?.name || '-'}</td>
                    <td style={styles.td}>
                      <span style={{ padding: '2px 10px', borderRadius: 12, fontSize: 13, fontWeight: 600, background: cc.bg, color: cc.color }}>
                        {l.event.replace('_', ' ')}
                      </span>
                    </td>
                    <td style={styles.td}>{l.phone || '-'}</td>
                    <td style={{ ...styles.td, fontSize: 14, color: '#9ca3af' }}>{new Date(l.createdAt).toLocaleString('en-IN')}</td>
                  </tr>
                );
              })}
              {!loading && connLogs.length === 0 && (
                <tr><td colSpan={4} style={{ ...styles.td, textAlign: 'center', color: '#9ca3af', padding: 24 }}>
                  <FiActivity size={28} style={{ opacity: 0.3, marginBottom: 6 }} /><div>No connection history yet</div>
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const styles = {
  card: { background: 'white', borderRadius: 14, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', border: '1px solid #e5e7eb' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: '10px 12px', borderBottom: '2px solid #f3f4f6', fontSize: 13, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.5, whiteSpace: 'nowrap' },
  td: { padding: '10px 12px', fontSize: 15, color: '#374151', whiteSpace: 'nowrap' },
  filterInput: { padding: '7px 10px', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 15, outline: 'none', background: '#f9fafb' },
};

export default WhatsappConnectionHistory;
