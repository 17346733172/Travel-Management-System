import React, { useEffect, useState } from 'react';
import { create } from 'zustand';

interface ToastState {
  message: string | null;
  type: 'success' | 'error' | 'info';
  show: (message: string, type?: 'success' | 'error' | 'info') => void;
  hide: () => void;
}

export const useToastStore = create<ToastState>((set) => ({
  message: null,
  type: 'info',
  show: (message, type = 'info') => {
    set({ message, type });
    window.setTimeout(() => {
      set((state) => (state.message === message ? { message: null } : state));
    }, 2800);
  },
  hide: () => set({ message: null }),
}));

export const ToastContainer: React.FC = () => {
  const { message, type } = useToastStore();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(Boolean(message));
  }, [message]);

  if (!visible || !message) return null;

  const colorMap = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    info: 'bg-[#2E3750] text-white',
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center px-4">
      <div
        className={`max-w-[360px] rounded-full px-4 py-2 text-center text-xs font-medium shadow-lg transition-all ${colorMap[type]}`}
      >
        {message}
      </div>
    </div>
  );
};
