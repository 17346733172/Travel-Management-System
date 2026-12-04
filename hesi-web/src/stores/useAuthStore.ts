import { create } from 'zustand';
import { authApi } from '../api/services';
import type { UserInfo } from '../types';

interface AuthState {
  token: string | null;
  user: UserInfo | null;
  loading: boolean;
  setSession: (token: string, user: UserInfo) => void;
  login: (username: string, password: string) => Promise<void>;
  switchDemo: (username: string) => Promise<void>;
  refreshMe: () => Promise<void>;
  logout: () => void;
}

function resolveInitialSession(): { token: string | null; user: UserInfo | null } {
  // 清理历史版本遗留的本地演示模式缓存
  localStorage.removeItem('hesi_app_mode');
  localStorage.removeItem('hesi_demo_db_v1');
  sessionStorage.removeItem('hesi_manual_logout');

  const savedToken = localStorage.getItem('hesi_token');
  const savedUserRaw = localStorage.getItem('hesi_user');
  if (savedToken?.startsWith('demo-token-')) {
    localStorage.removeItem('hesi_token');
    localStorage.removeItem('hesi_user');
    return { token: null, user: null };
  }

  if (savedToken && savedUserRaw) {
    try {
      return { token: savedToken, user: JSON.parse(savedUserRaw) as UserInfo };
    } catch {
      // ignore
    }
  }

  return { token: null, user: null };
}

const initialSession = resolveInitialSession();

export const useAuthStore = create<AuthState>((set) => ({
  token: initialSession.token,
  user: initialSession.user,
  loading: false,

  setSession: (token, user) => {
    localStorage.setItem('hesi_token', token);
    localStorage.setItem('hesi_user', JSON.stringify(user));
    set({ token, user });
  },

  login: async (username, password) => {
    set({ loading: true });
    try {
      const res = await authApi.login(username, password);
      localStorage.setItem('hesi_token', res.accessToken);
      localStorage.setItem('hesi_user', JSON.stringify(res.user));
      set({ token: res.accessToken, user: res.user });
    } finally {
      set({ loading: false });
    }
  },

  switchDemo: async (username) => {
    set({ loading: true });
    try {
      const res = await authApi.switchDemo(username);
      localStorage.setItem('hesi_token', res.accessToken);
      localStorage.setItem('hesi_user', JSON.stringify(res.user));
      set({ token: res.accessToken, user: res.user });
    } finally {
      set({ loading: false });
    }
  },

  refreshMe: async () => {
    try {
      const me = await authApi.me();
      localStorage.setItem('hesi_user', JSON.stringify(me));
      set({ user: me });
    } catch {
      localStorage.removeItem('hesi_token');
      localStorage.removeItem('hesi_user');
      set({ token: null, user: null });
    }
  },

  logout: () => {
    localStorage.removeItem('hesi_token');
    localStorage.removeItem('hesi_user');
    set({ token: null, user: null });
  },
}));
