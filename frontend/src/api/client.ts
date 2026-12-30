import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('orbit_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let failedQueue: Array<{ resolve: (t: string) => void; reject: (e: unknown) => void }> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((p) => {
    if (error) p.reject(error);
    else if (token) p.resolve(token);
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry && !original.url?.includes('/auth/login/')) {
      const refresh = localStorage.getItem('orbit_refresh_token');
      if (!refresh) {
        localStorage.removeItem('orbit_access_token');
        localStorage.removeItem('orbit_user');
        window.location.href = '/login';
        return Promise.reject(error);
      }
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (token: string) => {
              original.headers.Authorization = `Bearer ${token}`;
              resolve(api(original));
            },
            reject,
          });
        });
      }
      original._retry = true;
      isRefreshing = true;
      try {
        const res = await axios.post(`${API_BASE}/auth/refresh/`, { refresh });
        const newAccess = res.data.access;
        localStorage.setItem('orbit_access_token', newAccess);
        if (res.data.refresh) {
          localStorage.setItem('orbit_refresh_token', res.data.refresh);
        }
        processQueue(null, newAccess);
        original.headers.Authorization = `Bearer ${newAccess}`;
        return api(original);
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        localStorage.removeItem('orbit_access_token');
        localStorage.removeItem('orbit_refresh_token');
        localStorage.removeItem('orbit_user');
        window.location.href = '/login';
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(err: unknown, fallback = 'An unexpected error occurred.'): string {
  if (axios.isAxiosError(err)) {
    const d = err.response?.data;
    if (typeof d === 'string') {
      if (d.trim().startsWith('<!DOCTYPE') || d.trim().startsWith('<html')) {
        return `Server error (HTTP ${err.response?.status ?? 'error'}). Please check that the Orbit Attendance backend is running.`;
      }
      return d;
    }
    if (d?.detail) return String(d.detail);
    if (d && typeof d === 'object') {
      const firstKey = Object.keys(d)[0];
      if (firstKey) {
        const val = d[firstKey];
        return `${firstKey}: ${Array.isArray(val) ? val.join(', ') : String(val)}`;
      }
    }
    return err.message || fallback;
  }
  return fallback;
}
