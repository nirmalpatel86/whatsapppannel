import { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';

const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

const SERVICE_API_PREFIX = {
  whatsapp: '/auth',
  sms: '/sms/auth',
  bulkmail: '/bulkmail/auth',
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeService, setActiveService] = useState(localStorage.getItem('activeService') || 'whatsapp');
  const [isImpersonating, setIsImpersonating] = useState(!!localStorage.getItem('impersonatorToken'));

  useEffect(() => {
    const token = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    const savedService = localStorage.getItem('activeService') || 'whatsapp';
    if (token && savedUser) {
      setUser(JSON.parse(savedUser));
      setActiveService(savedService);
      if (savedService === 'whatsapp') {
        connectSocket(token);
      }
      const prefix = SERVICE_API_PREFIX[savedService];
      api.get(`${prefix}/me`).then(res => {
        setUser(res.data.user);
        localStorage.setItem('user', JSON.stringify(res.data.user));
      }).catch(() => {
        logout();
      }).finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activateSession = (service, token, sessionUser) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(sessionUser));
    localStorage.setItem('activeService', service);
    setUser(sessionUser);
    setActiveService(service);
    if (service === 'whatsapp') {
      connectSocket(token);
    } else {
      disconnectSocket();
    }
  };

  // Single login for all three portals — the backend picks whichever one the person
  // already has access to (see POST /core/login) instead of the caller naming one.
  // Returns { noAccess: true, coreToken, user } when they have no portal access yet, so
  // the caller (Login page) can offer to request one instead of landing on a dashboard.
  const login = async (phone, password) => {
    const res = await api.post('/core/login', { phone, password });
    if (res.data.noAccess) {
      return { noAccess: true, coreToken: res.data.coreToken, user: res.data.user };
    }
    const { token, user: loggedInUser, service } = res.data;
    activateSession(service, token, loggedInUser);
    return { noAccess: false, service, user: loggedInUser };
  };

  const updateProfile = async (updates) => {
    const prefix = SERVICE_API_PREFIX[activeService];
    const res = await api.put(`${prefix}/me`, updates);
    const updatedUser = res.data.user;
    setUser(updatedUser);
    localStorage.setItem('user', JSON.stringify(updatedUser));
    return updatedUser;
  };

  const register = async (name, phone, password, companyName, service = 'whatsapp') => {
    const prefix = SERVICE_API_PREFIX[service];
    const res = await api.post(`${prefix}/register`, { name, phone, password, companyName });
    const { token, user: registeredUser } = res.data;
    activateSession(service, token, registeredUser);
    return registeredUser;
  };

  // Moves to another portal the person already has access to, with no re-login — the
  // backend checks PortalAccess for the shared account behind the current token and
  // hands back a token scoped to the new portal. The caller (DashboardLayout) only calls
  // this once it already knows the portal is accessible (accessiblePortals); it offers a
  // "request access" action for the rest, so a failure here is just an unexpected race.
  // Returns { ok: true } on success, or { ok: false, error } otherwise.
  const switchService = async (service) => {
    if (service === activeService) return { ok: true };

    const prevToken = localStorage.getItem('token');
    const prevUser = localStorage.getItem('user');
    const prevService = activeService;

    try {
      const res = await api.post('/core/switch-portal', { portal: service });
      const { token, user: switchedUser } = res.data;
      activateSession(service, token, switchedUser);
      return { ok: true };
    } catch (err) {
      localStorage.setItem('token', prevToken);
      localStorage.setItem('user', prevUser);
      localStorage.setItem('activeService', prevService);
      return { ok: false, error: err.response?.data?.error };
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('activeService');
    localStorage.removeItem('impersonatorToken');
    localStorage.removeItem('impersonatorUser');
    localStorage.removeItem('impersonatorService');
    setUser(null);
    setActiveService('whatsapp');
    setIsImpersonating(false);
    disconnectSocket();
  };

  const impersonate = (token, impersonatedUser, service) => {
    // Stash the current admin session so "return to admin" can restore it without re-login.
    localStorage.setItem('impersonatorToken', localStorage.getItem('token'));
    localStorage.setItem('impersonatorUser', localStorage.getItem('user'));
    localStorage.setItem('impersonatorService', activeService);

    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(impersonatedUser));
    localStorage.setItem('activeService', service);
    setUser(impersonatedUser);
    setActiveService(service);
    setIsImpersonating(true);
    if (service === 'whatsapp') {
      connectSocket(token);
    } else {
      disconnectSocket();
    }
  };

  const stopImpersonation = () => {
    const adminToken = localStorage.getItem('impersonatorToken');
    const adminUser = localStorage.getItem('impersonatorUser');
    const adminService = localStorage.getItem('impersonatorService') || 'whatsapp';
    if (!adminToken || !adminUser) return;

    localStorage.setItem('token', adminToken);
    localStorage.setItem('user', adminUser);
    localStorage.setItem('activeService', adminService);
    localStorage.removeItem('impersonatorToken');
    localStorage.removeItem('impersonatorUser');
    localStorage.removeItem('impersonatorService');

    setUser(JSON.parse(adminUser));
    setActiveService(adminService);
    setIsImpersonating(false);
    if (adminService === 'whatsapp') {
      connectSocket(adminToken);
    } else {
      disconnectSocket();
    }
  };

  return (
    <AuthContext.Provider value={{
      user, login, register, logout, loading, activeService, setActiveService, updateProfile,
      impersonate, stopImpersonation, isImpersonating,
      switchService, accessiblePortals: user?.portals || [],
    }}>
      {children}
    </AuthContext.Provider>
  );
};
