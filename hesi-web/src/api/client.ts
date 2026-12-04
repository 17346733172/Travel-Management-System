import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

export const apiClient = axios.create({
  baseURL,
  timeout: 15000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('hesi_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('hesi_token');
      localStorage.removeItem('hesi_user');
    }
    const msg =
      error.response?.data?.message ||
      (error.code === 'ERR_NETWORK'
        ? '无法连接后端服务（请确认 hesi-api 已启动且 PostgreSQL 正常运行）'
        : error.message || '请求失败');
    const normalized = Array.isArray(msg) ? msg.join('；') : String(msg);
    return Promise.reject(new Error(normalized));
  },
);
