import type {
  AdminAccount,
  AdminDashboardPayload,
  AdminRole,
  AdminSessionInfo,
  AdminStatusPayload,
  Competition,
  CustomerNotification,
  CustomerPrivate,
  PaymentAccounts,
  PaymentMethod,
  PaymentRecord,
  PrizeTier,
  PublicTicket,
  SmsDispatchInfo,
  TicketRecord,
  WinnerAdminView,
  WinnerAnnouncement,
} from '../types';

async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Dogoggorri uumame (${res.status})`);
  }
  return data as T;
}

export const api = {
  getOverview: () =>
    apiRequest<{
      competitions: Competition[];
      winners: WinnerAnnouncement[];
      paymentAccounts: PaymentAccounts;
      publicAuditLogs: { id: string; action: string; targetId: string; summary: string; createdAt: string }[];
    }>('/api/public/overview'),

  getCompetitionDetail: (id: string) =>
    apiRequest<{ competition: Competition; publicTickets: PublicTicket[] }>(`/api/public/competitions/${encodeURIComponent(id)}`),

  getWinners: () => apiRequest<{ winners: WinnerAnnouncement[] }>('/api/public/winners'),

  requestOtp: (phone: string) =>
    apiRequest<{
      ok: boolean;
      phone: string;
      deliveryMode: 'sms' | 'preview';
      previewCode?: string;
      expiresInSeconds: number;
      message: string;
    }>('/api/auth/request-otp', { method: 'POST', body: { phone } }),

  verifyOtp: (phone: string, code: string) =>
    apiRequest<{ ok: boolean; phone: string; verificationToken: string }>('/api/auth/verify-otp', {
      method: 'POST',
      body: { phone, code },
    }),

  register: (payload: {
    fullName: string;
    publicDisplayName?: string;
    password: string;
    verificationToken: string;
  }) =>
    apiRequest<{ token: string; customer: CustomerPrivate }>('/api/auth/register', {
      method: 'POST',
      body: payload,
    }),

  login: (phone: string, password: string) =>
    apiRequest<{ token: string; customer: CustomerPrivate }>('/api/auth/login', {
      method: 'POST',
      body: { phone, password },
    }),

  telegramEnter: (payload: {
    fullName: string;
    phone: string;
    telegramUserId?: string;
    telegramUsername?: string;
    telegramPhotoUrl?: string;
    initData?: string;
  }) =>
    apiRequest<{ token: string; customer: CustomerPrivate; isNew: boolean }>('/api/auth/telegram-enter', {
      method: 'POST',
      body: payload,
    }),

  getCustomerMe: (token: string) =>
    apiRequest<{
      customer: CustomerPrivate;
      tickets: TicketRecord[];
      payments: PaymentRecord[];
      notifications: CustomerNotification[];
    }>('/api/customer/me', {
      token,
    }),

  markNotificationsRead: (token: string) =>
    apiRequest<{ ok: boolean }>('/api/customer/notifications/read', {
      method: 'POST',
      token,
    }),

  uploadPaymentScreenshot: (token: string, dataUrl: string, expectedAmount?: number) =>
    apiRequest<{
      url: string;
      mime: string;
      size: number;
      receiptCheck: {
        provider: string;
        detectedAmount: number;
        detectedRecipient: string;
        detectedRef?: string;
        statusText: string;
        verifiedAt: string;
      };
    }>('/api/payments/upload-screenshot', {
      method: 'POST',
      body: { dataUrl, expectedAmount },
      token,
    }),

  purchaseTickets: (
    token: string,
    payload: {
      competitionId: string;
      ticketNumbers: string[];
      method: PaymentMethod;
      screenshotUrl?: string;
      reference?: string;
    }
  ) =>
    apiRequest<{ payment: PaymentRecord; tickets: TicketRecord[]; message: string }>('/api/tickets/purchase', {
      method: 'POST',
      body: payload,
      token,
    }),

  getAdminStatus: () => apiRequest<AdminStatusPayload>('/api/admin/status'),

  setupAdmin: (password: string, fullName?: string) =>
    apiRequest<{ token: string; mode: 'claimed'; admin: AdminSessionInfo }>('/api/admin/setup', {
      method: 'POST',
      body: { password, fullName },
    }),

  loginAdmin: (password: string, username?: string) =>
    apiRequest<{ token: string; mode: 'env' | 'claimed'; admin: AdminSessionInfo }>('/api/admin/login', {
      method: 'POST',
      body: { password, username: username?.trim() || undefined },
    }),

  getAdminDashboard: (token: string) => apiRequest<AdminDashboardPayload>('/api/admin/dashboard', { token }),

  uploadMedia: (token: string, dataUrl: string) =>
    apiRequest<{ url: string; mime: string; size: number }>('/api/admin/upload', {
      method: 'POST',
      body: { dataUrl },
      token,
    }),

  createCompetition: (
    token: string,
    payload: {
      title: string;
      description: string;
      prizeAmount: number;
      prizeTiers: PrizeTier[];
      prizeImageUrl: string;
      ticketPrice: number;
      startNumber: number;
      endNumber: number;
      openingDate: string;
      closingDate: string;
      drawDate: string;
      status: string;
    }
  ) =>
    apiRequest<{ competition: Competition }>('/api/admin/competitions', {
      method: 'POST',
      body: payload,
      token,
    }),

  updateCompetition: (token: string, id: string, payload: Record<string, unknown>) =>
    apiRequest<{ competition: Competition }>(`/api/admin/competitions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
      token,
    }),

  updateMaxTicketLimit: (token: string, maxTicketLimit: number) =>
    apiRequest<{ maxTicketLimit: number }>('/api/admin/settings/ticket-limit', {
      method: 'PATCH',
      body: { maxTicketLimit },
      token,
    }),

  updatePaymentAccounts: (token: string, payload: Partial<PaymentAccounts>) =>
    apiRequest<{ paymentAccounts: PaymentAccounts }>('/api/admin/settings/payment-accounts', {
      method: 'PATCH',
      body: payload,
      token,
    }),

  createAdminAccount: (
    token: string,
    payload: { fullName: string; username: string; password: string; role: AdminRole }
  ) =>
    apiRequest<{ admin: AdminAccount }>('/api/admin/admins', {
      method: 'POST',
      body: payload,
      token,
    }),

  updateAdminAccount: (
    token: string,
    id: string,
    payload: { active?: boolean; role?: AdminRole; fullName?: string; password?: string }
  ) =>
    apiRequest<{ admin: AdminAccount }>(`/api/admin/admins/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
      token,
    }),

  deleteAdminAccount: (token: string, id: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/admins/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    }),

  verifyPayment: (token: string, paymentId: string, decision: 'verified' | 'cancelled', note?: string) =>
    apiRequest<{ payment: PaymentRecord; notification?: CustomerNotification; sms?: SmsDispatchInfo }>(
      `/api/admin/payments/${encodeURIComponent(paymentId)}/verify`,
      {
        method: 'POST',
        body: { decision, note },
        token,
      }
    ),

  lookupTicket: (token: string, competitionId: string, ticketNumber: string) =>
    apiRequest<{
      ticket: TicketRecord;
      eligible: boolean;
      owner: { fullName: string; publicDisplayName: string; phone: string };
      prizeAmount: number;
    }>('/api/admin/tickets/lookup', {
      method: 'POST',
      body: { competitionId, ticketNumber },
      token,
    }),

  publishWinner: (
    token: string,
    payload: {
      competitionId: string;
      winningTicketNumber: string;
      winnerName: string;
      prizeAmount: number;
      prizeRank?: 1 | 2 | 3;
      prizeLabel?: string;
      drawDate: string;
      drawVideoUrl: string;
    }
  ) =>
    apiRequest<{ winner: WinnerAdminView; notification?: CustomerNotification; sms?: SmsDispatchInfo }>(
      '/api/admin/winners/publish',
      {
        method: 'POST',
        body: payload,
        token,
      }
    ),

  correctWinner: (
    token: string,
    winnerId: string,
    payload: {
      correctionReason: string;
      drawVideoUrl?: string;
      drawDate?: string;
      prizeAmount?: number;
    }
  ) =>
    apiRequest<{ winner: WinnerAdminView }>(`/api/admin/winners/${encodeURIComponent(winnerId)}/correct`, {
      method: 'PATCH',
      body: payload,
      token,
    }),

  getBackupSnapshot: (token: string) =>
    apiRequest<Record<string, unknown>>('/api/admin/backup', {
      token,
    }),

  restoreBackup: (token: string, payload: Record<string, unknown>) =>
    apiRequest<{
      ok: boolean;
      restored: {
        competitions: number;
        customers: number;
        tickets: number;
        payments: number;
        winners: number;
        notifications: number;
      };
    }>('/api/admin/restore', {
      method: 'POST',
      body: payload,
      token,
    }),
};

export function formatEtb(amount: number): string {
  return `Birrii ${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatDateOm(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Faayila dubbisuu hin dandeenye.'));
    reader.readAsDataURL(file);
  });
}
