import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import Swal from 'sweetalert2';
import { FiPhone, FiLock, FiMessageSquare, FiMail, FiSmartphone, FiCheck, FiClock } from 'react-icons/fi';

const SERVICE_DASHBOARD = {
  whatsapp: '/dashboard',
  sms: '/sms/dashboard',
  bulkmail: '/bulkmail/dashboard',
};

const PORTALS = [
  { id: 'whatsapp', label: 'WhatsApp', icon: FiSmartphone },
  { id: 'sms', label: 'SMS', icon: FiMessageSquare },
  { id: 'bulkmail', label: 'Bulk Mail', icon: FiMail },
];

const Login = () => {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  // Set only when a login succeeds but the account has no portal access yet — swaps the
  // form out for a "request access" screen using the core-only token the backend handed back.
  const [pending, setPending] = useState(null); // { coreToken, user }
  const [requestedPortals, setRequestedPortals] = useState([]);
  const [requesting, setRequesting] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await login(phone, password);
      if (result.noAccess) {
        setPending({ coreToken: result.coreToken, user: result.user });
      } else {
        Swal.fire({ icon: 'success', title: 'Welcome!', text: 'Login successful', timer: 1500, showConfirmButton: false });
        navigate(SERVICE_DASHBOARD[result.service]);
      }
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Login Failed', text: err.response?.data?.error || 'Invalid credentials' });
    } finally {
      setLoading(false);
    }
  };

  const requestAccess = async (portal) => {
    setRequesting(portal);
    try {
      await api.post('/core/access-requests', { portal }, {
        headers: { Authorization: `Bearer ${pending.coreToken}` },
      });
      setRequestedPortals((prev) => [...prev, portal]);
      Swal.fire({ icon: 'success', title: 'Request sent', text: 'An admin will review it shortly.', timer: 2000, showConfirmButton: false });
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Could not send request', text: err.response?.data?.error || 'Something went wrong' });
    } finally {
      setRequesting(null);
    }
  };

  return (
    <div style={styles.container} className="rp-auth-container">
      <div style={styles.leftPanel} className="rp-auth-left">
        <div style={styles.brandContent}>
          <div style={styles.logoWrapper}>
            <span style={styles.logoText}>Leadofy</span>
            <div style={styles.logoUnderline} />
          </div>
          <p style={styles.tagline}>Simplifying Business Communication</p>
          <div style={styles.features}>
            <div style={styles.featureItem}>Multi-channel WhatsApp messaging</div>
            <div style={styles.featureItem}>Bulk SMS & transactional routes</div>
            <div style={styles.featureItem}>Email campaigns with tracking</div>
            <div style={styles.featureItem}>Wallet-based billing system</div>
          </div>
        </div>
      </div>
      <div style={styles.rightPanel} className="rp-auth-right">
        <div style={styles.card}>
          {!pending ? (
            <>
              <div style={styles.header}>
                <h1 style={styles.title}>Welcome back</h1>
                <p style={styles.subtitle}>Sign in to your account</p>
              </div>

              <form onSubmit={handleSubmit}>
                <div style={styles.field}>
                  <label style={styles.label}>Mobile Number</label>
                  <div style={styles.inputWrapper}>
                    <FiPhone size={16} color="#9ca3af" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      style={styles.input}
                      required
                      placeholder="919876543210"
                    />
                  </div>
                </div>
                <div style={styles.field}>
                  <label style={styles.label}>Password</label>
                  <div style={styles.inputWrapper}>
                    <FiLock size={16} color="#9ca3af" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      style={styles.input}
                      required
                      placeholder="Enter your password"
                    />
                  </div>
                </div>
                <button type="submit" style={styles.button} disabled={loading}>
                  {loading ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
              <p style={styles.footer}>
                Don't have an account? <Link to="/register" style={styles.link}>Register</Link>
              </p>
            </>
          ) : (
            <>
              <div style={styles.header}>
                <h1 style={styles.title}>Hi, {pending.user.name}</h1>
                <p style={styles.subtitle}>
                  You're signed in, but you don't have access to any panel yet. Pick one below to request access — an admin will be notified.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {PORTALS.map((p) => {
                  const requested = requestedPortals.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      onClick={() => !requested && requestAccess(p.id)}
                      disabled={requesting === p.id || requested}
                      style={{
                        ...styles.portalBtn,
                        ...(requested ? styles.portalBtnDone : {}),
                      }}
                    >
                      <p.icon size={18} />
                      <span style={{ flex: 1, textAlign: 'left' }}>{p.label}</span>
                      {requested ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600 }}>
                          <FiClock size={14} /> Requested
                        </span>
                      ) : requesting === p.id ? (
                        'Sending...'
                      ) : (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600 }}>
                          Request access <FiCheck size={14} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                onClick={() => { setPending(null); setRequestedPortals([]); }}
                style={styles.backBtn}
              >
                Back to login
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const styles = {
  container: { minHeight: '100vh', display: 'flex' },
  leftPanel: {
    flex: 1, background: '#111827', display: 'flex',
    alignItems: 'center', justifyContent: 'center', padding: 48,
  },
  brandContent: { maxWidth: 400 },
  logoWrapper: { display: 'inline-block', marginBottom: 16 },
  logoText: { fontSize: 44, fontWeight: 800, color: '#ffffff', letterSpacing: -1 },
  logoUnderline: { height: 4, background: '#e8b931', borderRadius: 2, marginTop: 4 },
  tagline: { fontSize: 18, color: '#9ca3af', margin: '0 0 40px', fontStyle: 'italic' },
  features: { display: 'flex', flexDirection: 'column', gap: 14 },
  featureItem: {
    display: 'flex', alignItems: 'center', gap: 10, color: '#d1d5db',
    fontSize: 16, paddingLeft: 16, borderLeft: '2px solid #e8b931',
  },
  rightPanel: {
    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: '#f1f5f9', padding: 48,
  },
  card: {
    background: 'white', borderRadius: 16, padding: 40,
    width: 460, maxWidth: '100%', boxShadow: '0 4px 24px rgba(0,0,0,0.06)',
  },
  header: { marginBottom: 24 },
  title: { margin: 0, color: '#111827', fontSize: 28, fontWeight: 700 },
  subtitle: { margin: '6px 0 0', color: '#6b7280', fontSize: 16 },
  field: { marginBottom: 20 },
  label: { display: 'block', marginBottom: 6, fontWeight: 500, color: '#374151', fontSize: 15 },
  inputWrapper: {
    display: 'flex', alignItems: 'center', gap: 10, padding: '0 12px',
    border: '1px solid #e5e7eb', borderRadius: 10, background: '#f9fafb',
    transition: 'border-color 0.2s',
  },
  input: {
    flex: 1, padding: '11px 0', border: 'none', background: 'none',
    fontSize: 16, outline: 'none', color: '#111827',
  },
  button: {
    width: '100%', padding: 12, background: '#e8b931', color: '#ffffff',
    border: 'none', borderRadius: 10, fontSize: 17, fontWeight: 700,
    cursor: 'pointer', marginTop: 8, boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
  },
  footer: { textAlign: 'center', marginTop: 24, color: '#6b7280', fontSize: 16 },
  link: { color: '#e8b931', fontWeight: 600 },
  portalBtn: {
    display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '14px 16px',
    background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 12,
    cursor: 'pointer', fontSize: 16, color: '#111827', fontWeight: 600,
  },
  portalBtnDone: { background: '#f0fdf4', borderColor: '#bbf7d0', color: '#16a34a', cursor: 'default' },
  backBtn: {
    width: '100%', padding: 10, background: 'none', color: '#6b7280',
    border: 'none', fontSize: 15, cursor: 'pointer', marginTop: 20, textAlign: 'center',
  },
};

export default Login;
