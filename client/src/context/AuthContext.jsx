import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('agentpay_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('agentpay_token');
    if (!token) {
      setLoading(false);
      return;
    }
    authApi
      .me()
      .then((res) => {
        setUser(res.data);
        localStorage.setItem('agentpay_user', JSON.stringify(res.data));
      })
      .catch(() => {
        localStorage.removeItem('agentpay_token');
        localStorage.removeItem('agentpay_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (credentials) => {
    const res = await authApi.login(credentials);
    const { token, ...userData } = res.data;
    localStorage.setItem('agentpay_token', token);
    localStorage.setItem('agentpay_user', JSON.stringify(userData));
    setUser(userData);
    return userData;
  };

  const register = async (payload) => {
    const res = await authApi.register(payload);
    const { token, ...userData } = res.data;
    localStorage.setItem('agentpay_token', token);
    localStorage.setItem('agentpay_user', JSON.stringify(userData));
    setUser(userData);
    return userData;
  };

  const logout = () => {
    localStorage.removeItem('agentpay_token');
    localStorage.removeItem('agentpay_user');
    setUser(null);
  };

  const refreshUser = async () => {
    const res = await authApi.me();
    setUser(res.data);
    localStorage.setItem('agentpay_user', JSON.stringify(res.data));
    return res.data;
  };

  const value = useMemo(
    () => ({ user, loading, login, register, logout, refreshUser, isAuthenticated: !!user }),
    [user, loading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
