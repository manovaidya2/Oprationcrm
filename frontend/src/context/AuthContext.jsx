import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { pageCache } from '@/lib/pageCache';
import { clearApiCache } from '@/lib/api';
import { phdAs, setPhdAs } from '@/lib/phdAs';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const AuthContext = createContext(null);

async function apiLogin(email, password) {
  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'Login failed'); }
  return res.json();
}

async function apiMe(token) {
  const res = await fetch(`${BASE_URL}/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error('Not authenticated');
  return res.json();
}

export function AuthProvider({ children }) {
  const [user,    setUser]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [asPhd, setAsPhd] = useState(phdAs);   // Admin works as this PhD login ('' = as itself), in this tab (lib/phdAs.js)
  const [switchedCenter, setSwitchedCenter] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('crm_switched_center') || 'null'); }
    catch { return null; }
  });

  useEffect(() => {
    const token = localStorage.getItem('crm_token');
    if (!token) { setLoading(false); return; }
    apiMe(token)
      .then(d => setUser(d.user))
      .catch(() => localStorage.removeItem('crm_token'))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await apiLogin(email, password);
    pageCache.clear(); clearApiCache();
    localStorage.setItem('crm_token', data.token);
    sessionStorage.removeItem('crm_switched_center');
    setSwitchedCenter(null);
    setPhdAs(''); setAsPhd('');
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    pageCache.clear(); clearApiCache();
    localStorage.removeItem('crm_token');
    sessionStorage.removeItem('crm_switched_center');
    setSwitchedCenter(null);
    setPhdAs(''); setAsPhd('');
    setUser(null);
  }, []);

  const updateUser = useCallback((nextUser) => {
    setUser(prev => { const { adminAs: _as, ...next } = nextUser || {}; return nextUser ? { ...next, role: prev?.role || next.role } : nextUser; });   // (the role is the login's own, also while Admin works as a PhD login)
  }, []);

  // Admin opens the panel of a PhD login and works there as that login; '' leads back
  const workAsPhd = useCallback((role) => {
    pageCache.clear(); clearApiCache();
    setPhdAs(role); setAsPhd(phdAs());
  }, []);

  const switchToCenter = useCallback((center) => {
    if (!center || user?.role === 'ViewerCounselor') return;   // a Viewer Counselor does not switch into a centre panel
    const next = { _id: center._id, name: center.name || center.organisationName || 'Center' };
    sessionStorage.setItem('crm_switched_center', JSON.stringify(next));
    setSwitchedCenter(next);
  }, [user]);

  const switchBackToCounselor = useCallback(() => {
    sessionStorage.removeItem('crm_switched_center');
    setSwitchedCenter(null);
  }, []);

  if (loading) return (
    <div className="flex h-screen items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );

  // what the pages get: while Admin works as a PhD login, a user with that login's role (the pages, the menu and the routes go by it)
  const acting = user?.role === 'Admin' && asPhd ? { ...user, role: asPhd, adminAs: true } : user;
  return <AuthContext.Provider value={{ user: acting, login, logout, updateUser, workAsPhd, switchedCenter, switchToCenter, switchBackToCounselor }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
