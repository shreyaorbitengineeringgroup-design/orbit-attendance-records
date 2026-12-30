import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  isAdmin: boolean;
  isHROrAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('orbit_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('orbit_access_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/auth/me/')
      .then((res) => {
        setUser(res.data);
        localStorage.setItem('orbit_user', JSON.stringify(res.data));
      })
      .catch(() => {
        localStorage.removeItem('orbit_access_token');
        localStorage.removeItem('orbit_refresh_token');
        localStorage.removeItem('orbit_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (username: string, password: string) => {
    const res = await api.post('/auth/login/', { username, password });
    localStorage.setItem('orbit_access_token', res.data.access);
    localStorage.setItem('orbit_refresh_token', res.data.refresh);
    localStorage.setItem('orbit_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
  };

  const logout = () => {
    localStorage.removeItem('orbit_access_token');
    localStorage.removeItem('orbit_refresh_token');
    localStorage.removeItem('orbit_user');
    setUser(null);
  };

  const isAdmin = user?.role === 'ADMIN';
  const isHROrAdmin = user?.role === 'ADMIN' || user?.role === 'HR';

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, isAdmin, isHROrAdmin }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
