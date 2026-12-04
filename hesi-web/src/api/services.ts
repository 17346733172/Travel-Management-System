import { apiClient } from './client';
import type {
  AiCardItem,
  AiCitationItem,
  AiConversationItem,
  AiFaqItem,
  BudgetReportData,
  DemoAccount,
  DocumentItem,
  DocumentListScope,
  ExpenseCategory,
  InvoiceItem,
  InvoiceType,
  PersonalReportData,
  ProfileOverview,
  QuickNoteItem,
  ShortcutConfig,
  TemplateType,
  TravelOrderItem,
  UserInfo,
} from '../types';

export const authApi = {
  login: async (username: string, password: string) => {
    const { data } = await apiClient.post<{ accessToken: string; user: UserInfo }>('/auth/login', {
      username,
      password,
    });
    return data;
  },
  getDemoAccounts: async () => {
    const { data } = await apiClient.get<DemoAccount[]>('/auth/demo-accounts');
    return data;
  },
  switchDemo: async (username: string) => {
    const { data } = await apiClient.post<{ accessToken: string; user: UserInfo }>(
      '/auth/switch-demo',
      { username },
    );
    return data;
  },
  me: async () => {
    const { data } = await apiClient.get<UserInfo>('/auth/me');
    return data;
  },
};

export const documentsApi = {
  list: async (scope: DocumentListScope, keyword?: string) => {
    const { data } = await apiClient.get<DocumentItem[]>('/documents', {
      params: { scope, ...(keyword ? { keyword } : {}) },
    });
    return data;
  },
  getOne: async (id: string) => {
    const { data } = await apiClient.get<DocumentItem>(`/documents/${id}`);
    return data;
  },
  create: async (payload: {
    templateType: TemplateType;
    category: ExpenseCategory;
    title: string;
    amount: string;
    invoiceIds?: string[];
    ccUserIds?: string[];
    formData?: Record<string, unknown>;
  }) => {
    const { data } = await apiClient.post<DocumentItem>('/documents', payload);
    return data;
  },
  markPrinted: async (id: string) => {
    const { data } = await apiClient.patch<DocumentItem>(`/documents/${id}/print`);
    return data;
  },
  softDelete: async (id: string) => {
    const { data } = await apiClient.delete<DocumentItem>(`/documents/${id}`);
    return data;
  },
  restore: async (id: string) => {
    const { data } = await apiClient.post<DocumentItem>(`/documents/${id}/restore`);
    return data;
  },
  permanentDelete: async (id: string) => {
    const { data } = await apiClient.delete(`/documents/${id}/permanent`);
    return data;
  },
  exportCsvBlob: async () => {
    const { data } = await apiClient.get<Blob>('/documents/export/csv', {
      responseType: 'blob',
    });
    return data;
  },
};

export const approvalsApi = {
  action: async (documentId: string, action: 'APPROVE' | 'REJECT' | 'PAY', comment?: string) => {
    const { data } = await apiClient.post(`/approvals/${documentId}/action`, {
      action,
      comment,
    });
    return data;
  },
};

export const invoicesApi = {
  list: async (status?: 'UNUSED' | 'IN_USE' | 'REIMBURSED') => {
    const { data } = await apiClient.get<InvoiceItem[]>('/invoices', {
      params: status ? { status } : {},
    });
    return data;
  },
  create: async (payload: {
    invoiceNo: string;
    invoiceCode?: string;
    invoiceType: InvoiceType;
    sellerName: string;
    sellerTaxNo?: string;
    amount: string;
    invoiceDate: string;
  }) => {
    const { data } = await apiClient.post<InvoiceItem>('/invoices', payload);
    return data;
  },
  scanMock: async () => {
    const { data } = await apiClient.post<InvoiceItem>('/invoices/scan-mock');
    return data;
  },
  verifyTaxNo: async (taxNo: string) => {
    const { data } = await apiClient.post<{
      valid: boolean;
      taxNo: string;
      companyName?: string;
      taxpayerType?: string;
      registrationStatus?: string;
      message: string;
    }>('/invoices/verify-tax-no', { taxNo });
    return data;
  },
};

export const quickNotesApi = {
  list: async () => {
    const { data } = await apiClient.get<QuickNoteItem[]>('/quick-notes');
    return data;
  },
  create: async (payload: {
    expenseType: string;
    amount: string;
    occurredAt: string;
    remark?: string;
  }) => {
    const { data } = await apiClient.post<QuickNoteItem>('/quick-notes', payload);
    return data;
  },
  remove: async (id: string) => {
    await apiClient.delete(`/quick-notes/${id}`);
  },
  convert: async (id: string) => {
    const { data } = await apiClient.post<DocumentItem>(`/quick-notes/${id}/convert`);
    return data;
  },
};

export const reportsApi = {
  personal: async (range: string, startDate?: string, endDate?: string) => {
    const { data } = await apiClient.get<PersonalReportData>('/reports/personal', {
      params: { range, startDate, endDate },
    });
    return data;
  },
  budget: async (range: string) => {
    const { data } = await apiClient.get<BudgetReportData>('/reports/budget', {
      params: { range },
    });
    return data;
  },
};

export const ordersApi = {
  list: async () => {
    const { data } = await apiClient.get<TravelOrderItem[]>('/orders');
    return data;
  },
  submitConsultation: async (payload: {
    companyName: string;
    contactName: string;
    contactPhone: string;
    remark?: string;
  }) => {
    const { data } = await apiClient.post<TravelOrderItem>('/orders/consultation', payload);
    return data;
  },
  createOrder: async (payload: {
    orderType: 'FLIGHT' | 'HOTEL' | 'TRAIN';
    title: string;
    amount: string;
    detailJson?: Record<string, unknown>;
  }) => {
    const { data } = await apiClient.post<TravelOrderItem>('/orders', payload);
    return data;
  },
};

export const profileApi = {
  overview: async () => {
    const { data } = await apiClient.get<ProfileOverview>('/profile/overview');
    return data;
  },
  updateUser: async (payload: {
    name?: string;
    phone?: string;
    email?: string;
    bankCardJson?: Record<string, unknown>;
  }) => {
    const { data } = await apiClient.patch<UserInfo>('/profile/user', payload);
    return data;
  },
  updateShortcuts: async (shortcuts: ShortcutConfig[]) => {
    const { data } = await apiClient.patch<ShortcutConfig[]>('/profile/shortcuts', { shortcuts });
    return data;
  },
  updateConfig: async (payload: Record<string, unknown>) => {
    const { data } = await apiClient.patch('/profile/config', payload);
    return data;
  },
  contacts: async () => {
    const { data } = await apiClient.get<
      Array<{
        id: string;
        username: string;
        name: string;
        department: string;
        title: string;
        role: string;
        phone?: string;
        email?: string;
      }>
    >('/profile/contacts');
    return data;
  },
};

export interface AiStreamHandlers {
  onMeta?: (data: { conversationId: string }) => void;
  onStatus?: (data: { step: string }) => void;
  onToken?: (data: { delta: string }) => void;
  onCard?: (card: AiCardItem) => void;
  onCitation?: (data: { items: AiCitationItem[] }) => void;
  onDone?: (data: Record<string, unknown>) => void;
  onError?: (err: Error) => void;
}

export const aiAssistantApi = {
  streamChat: async (
    payload: { message: string; conversationId?: string; images?: string[] },
    handlers: AiStreamHandlers,
  ) => {
    const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';
    const token = localStorage.getItem('hesi_token');

    const response = await fetch(`${baseURL}/ai-assistant/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok || !response.body) {
      const text = await response.text().catch(() => '');
      throw new Error(text || `AI 服务请求失败 (${response.status})`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';

      for (const block of blocks) {
        if (!block.trim()) continue;
        let eventName = 'message';
        const dataLines: string[] = [];

        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length === 0) continue;

        let parsed: any = {};
        try {
          parsed = JSON.parse(dataLines.join('\n'));
        } catch {
          parsed = { raw: dataLines.join('\n') };
        }

        if (eventName === 'meta') handlers.onMeta?.(parsed);
        else if (eventName === 'status') handlers.onStatus?.(parsed);
        else if (eventName === 'token') handlers.onToken?.(parsed);
        else if (eventName === 'card') handlers.onCard?.(parsed);
        else if (eventName === 'citation') handlers.onCitation?.(parsed);
        else if (eventName === 'done') handlers.onDone?.(parsed);
        else if (eventName === 'error') {
          handlers.onError?.(new Error(parsed?.message || 'AI 对话发生错误'));
        }
      }
    }
  },

  listConversations: async () => {
    const { data } = await apiClient.get<AiConversationItem[]>('/ai-assistant/conversations');
    return data;
  },

  getConversation: async (id: string) => {
    const { data } = await apiClient.get<{
      id: string;
      title: string;
      messages: Array<{
        id: string;
        role: 'user' | 'assistant';
        content: string;
        imagesJson: string[];
        cardsJson: AiCardItem[];
        citationsJson: AiCitationItem[];
        createdAt: string;
      }>;
    }>(`/ai-assistant/conversations/${id}`);
    return data;
  },

  deleteConversation: async (id: string) => {
    const { data } = await apiClient.delete(`/ai-assistant/conversations/${id}`);
    return data;
  },

  listFaqs: async () => {
    const { data } = await apiClient.get<AiFaqItem[]>('/ai-assistant/faqs');
    return data;
  },

  createFaq: async (payload: {
    question: string;
    answer: string;
    systemTag?: string;
    keywords?: string;
    priority?: number;
  }) => {
    const { data } = await apiClient.post<AiFaqItem>('/ai-assistant/faqs', payload);
    return data;
  },
};
