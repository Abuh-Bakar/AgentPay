import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('agentpay_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const path = window.location.pathname;
      if (!path.includes('/login') && !path.includes('/register') && path !== '/') {
        localStorage.removeItem('agentpay_token');
        localStorage.removeItem('agentpay_user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;

// Auth
export const authApi = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
  updateProfile: (data) => api.patch('/auth/me', data)
};

// Agents
export const agentsApi = {
  list: () => api.get('/agents'),
  stats: () => api.get('/agents/stats'),
  get: (id) => api.get(`/agents/${id}`),
  create: (data) => api.post('/agents', data),
  update: (id, data) => api.patch(`/agents/${id}`, data),
  remove: (id) => api.delete(`/agents/${id}`),
  run: (id, data) => api.post(`/agents/${id}/run`, data, { timeout: 90000 })
};

// Services / Marketplace
export const servicesApi = {
  list: (params) => api.get('/services', { params }),
  get: (id) => api.get(`/services/${id}`),
  create: (data) => api.post('/services', data)
};

// Payments / Transactions
export const paymentsApi = {
  quote: (data) => api.post('/payments/quote', data),
  execute: (data) => api.post('/payments/execute', data),
  history: (params) => api.get('/payments/history', { params }),
  get: (id) => api.get(`/payments/${id}`),
  verify: (id) => api.get(`/payments/${id}/verify`),
  analytics: () => api.get('/payments/analytics')
};

// Approvals
export const approvalsApi = {
  list: (params) => api.get('/approvals', { params }),
  approve: (id, note) => api.post(`/approvals/${id}/approve`, { note }),
  reject: (id, note) => api.post(`/approvals/${id}/reject`, { note })
};

// Wallet
export const walletApi = {
  get: () => api.get('/wallet'),
  balance: () => api.get('/wallet/balance'),
  transactions: (params) => api.get('/wallet/transactions', { params })
};
