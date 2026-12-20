import type {
  CardMessage,
  DigitalCard,
  NotificationItem,
  OrderRecord,
  PaymentRecord,
  ProductItem,
  SubscriptionPlan,
  SubscriptionRecord,
  SupportTicket,
  UserAccount,
  AuditLogEntry,
} from '../types';

// Keep custom session token strictly in JS memory (never localStorage/sessionStorage).
let inMemorySessionToken: string | null = null;

export function setSessionToken(token: string | null) {
  inMemorySessionToken = token;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (inMemorySessionToken) {
    headers.Authorization = `Bearer ${inMemorySessionToken}`;
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Auth
  me: () =>
    request<{ user: UserAccount | null; hasSuperAdmin: boolean; googleAuthEnabled?: boolean }>(
      '/api/v1/auth/me',
    ),
  signup: (body: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    businessName?: string;
    acceptTerms: true;
  }) =>
    request<{ user: UserAccount; token?: string }>('/api/v1/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string }) =>
    request<{ user: UserAccount; token?: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  googleLogin: (idToken: string) =>
    request<{ user: UserAccount; token?: string }>('/api/v1/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }),
  bootstrapAdmin: (body: {
    fullName: string;
    email: string;
    password: string;
    bootstrapToken?: string;
  }) =>
    request<{ user: UserAccount; token?: string }>('/api/v1/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  logout: () => request<{ ok: boolean }>('/api/v1/auth/logout', { method: 'POST' }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>('/api/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Public
  getHealth: () => request<{ status: string; services: Record<string, string>; counts: Record<string, number> }>('/api/v1/health'),
  getPlans: () => request<{ plans: SubscriptionPlan[] }>('/api/v1/public/plans'),
  getProducts: () => request<{ products: ProductItem[] }>('/api/v1/public/products'),
  getSamples: () => request<{ cards: DigitalCard[] }>('/api/v1/public/samples'),
  getPublicCard: (slug: string) => request<{ card: DigitalCard }>(`/api/v1/public/cards/${encodeURIComponent(slug)}`),
  trackCardEvent: (slug: string, event: string) =>
    request<{ ok: boolean }>(`/api/v1/public/cards/${encodeURIComponent(slug)}/track`, {
      method: 'POST',
      body: JSON.stringify({ event }),
    }).catch(() => ({ ok: false })),
  askCardAssistant: (slug: string, message: string, history: Array<{ role: 'user' | 'assistant'; text: string }>) =>
    request<{ reply: string }>(`/api/v1/public/cards/${encodeURIComponent(slug)}/assistant`, {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),
  sendCardMessage: (
    slug: string,
    body: { senderName: string; senderPhone: string; senderEmail?: string; message: string },
  ) =>
    request<{ ok: boolean; id: string }>(`/api/v1/public/cards/${encodeURIComponent(slug)}/messages`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  submitUpgradeInquiry: (body: {
    name: string;
    email: string;
    phone: string;
    planId: 'pro' | 'business' | 'premium';
    billingCycle: 'monthly' | 'yearly';
    note?: string;
  }) =>
    request<{ ok: boolean; referenceId: string }>('/api/v1/public/upgrade-inquiry', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  submitContact: (body: { name: string; email: string; phone?: string; message: string }) =>
    request<{ ok: boolean; referenceId: string }>('/api/v1/public/contact', { method: 'POST', body: JSON.stringify(body) }),

  // Customer
  getMyAnalytics: () =>
    request<{
      totals: import('../types').CardAnalytics;
      perCard: Array<{
        cardId: string;
        title: string;
        slug: string;
        status: DigitalCard['status'];
        analytics: import('../types').CardAnalytics;
      }>;
    }>('/api/v1/analytics/me'),
  getMyMessages: () => request<{ messages: CardMessage[] }>('/api/v1/messages/me'),
  markCardMessageRead: (id: string) =>
    request<{ ok: boolean; message: CardMessage }>(`/api/v1/messages/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    }),
  deleteCardMessage: (id: string) =>
    request<{ ok: boolean }>(`/api/v1/messages/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  askCustomerAssistant: (message: string, history: Array<{ role: 'user' | 'assistant'; text: string }>) =>
    request<{ reply: string }>('/api/v1/assistant/customer', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),
  getMyCards: () => request<{ cards: DigitalCard[] }>('/api/v1/cards'),
  checkSlug: (slug: string, excludeId?: string) =>
    request<{ available: boolean; normalized: string; reason?: string }>(
      `/api/v1/cards/check-slug/${encodeURIComponent(slug)}${excludeId ? `?excludeId=${encodeURIComponent(excludeId)}` : ''}`,
    ),
  createCard: (body: Partial<DigitalCard>) =>
    request<{ card: DigitalCard }>('/api/v1/cards', { method: 'POST', body: JSON.stringify(body) }),
  updateCard: (id: string, body: Partial<DigitalCard> & { expectedVersion?: number }) =>
    request<{ card: DigitalCard }>(`/api/v1/cards/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  updateCardStatus: (id: string, status: DigitalCard['status']) =>
    request<{ card: DigitalCard }>(`/api/v1/cards/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  deleteCard: (id: string) => request<{ ok: boolean }>(`/api/v1/cards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  syncCards: (cards: DigitalCard[]) =>
    request<{ synced: number; cards: DigitalCard[] }>('/api/v1/cards/sync', {
      method: 'POST',
      body: JSON.stringify({ cards }),
    }),

  getMyOrders: () => request<{ orders: OrderRecord[] }>('/api/v1/orders'),
  createOrder: (body: { productId: string; quantity: number; shippingAddress: string; notes?: string; idempotencyKey?: string }) =>
    request<{ order: OrderRecord }>('/api/v1/orders', { method: 'POST', body: JSON.stringify(body) }),

  getMySubscription: () => request<{ subscriptions: SubscriptionRecord[]; current: SubscriptionRecord | null }>('/api/v1/subscriptions/me'),
  getMyPayments: () => request<{ payments: PaymentRecord[] }>('/api/v1/payments'),
  submitManualUpi: (body: {
    targetType: 'subscription' | 'order';
    targetId: string;
    planId?: string;
    billingCycle?: string;
    upiReference: string;
    proofNote?: string;
  }) => request<{ payment: PaymentRecord }>('/api/v1/payments/manual-upi', { method: 'POST', body: JSON.stringify(body) }),

  getNotifications: () => request<{ notifications: NotificationItem[] }>('/api/v1/notifications'),
  markNotificationRead: (id: string) =>
    request<{ ok: boolean }>(`/api/v1/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),

  getSupportTickets: () => request<{ tickets: SupportTicket[] }>('/api/v1/support'),
  createSupportTicket: (body: {
    category: SupportTicket['category'];
    priority: SupportTicket['priority'];
    subject: string;
    description: string;
  }) => request<{ ticket: SupportTicket }>('/api/v1/support', { method: 'POST', body: JSON.stringify(body) }),

  updateProfile: (body: { fullName?: string; phone?: string; businessName?: string; preferredLanguage?: 'en' | 'hi' }) =>
    request<{ user: UserAccount }>('/api/v1/account/profile', { method: 'PATCH', body: JSON.stringify(body) }),
  exportAccountData: () => request<Record<string, unknown>>('/api/v1/account/export'),

  // Admin
  getAdminInquiries: () =>
    request<{
      inquiries: Array<{
        id: string;
        name: string;
        email: string;
        phone?: string;
        message: string;
        createdAt: string;
      }>;
    }>('/api/v1/admin/inquiries'),
  askWebsiteAssistant: (message: string, history: Array<{ role: 'user' | 'assistant'; text: string }>) =>
    request<{ reply: string }>('/api/v1/public/assistant', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),
  askAdminAssistant: (message: string, history: Array<{ role: 'user' | 'assistant'; text: string }>) =>
    request<{ reply: string }>('/api/v1/assistant/admin', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),
  getAdminOverview: () =>
    request<{
      customers: { total: number; active: number; suspended: number };
      cards: { total: number; published: number; draft: number; archived: number };
      orders: { total: number; pending: number; delivered: number };
      subscriptions: { active: number; expired: number };
      financials: {
        verifiedRevenueMinor: number;
        refundedMinor: number;
        netRecordedRevenueMinor: number;
        pendingPaymentValueMinor: number;
        pendingReviewCount: number;
      };
      recentAuditLogs: AuditLogEntry[];
    }>('/api/v1/admin/overview'),
  getAdminCustomers: () => request<{ customers: UserAccount[] }>('/api/v1/admin/customers'),
  updateCustomerStatus: (id: string, status: 'active' | 'suspended') =>
    request<{ customer: UserAccount }>(`/api/v1/admin/customers/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getAdminCards: () => request<{ cards: DigitalCard[] }>('/api/v1/admin/cards'),
  updateAdminCardStatus: (id: string, status: DigitalCard['status']) =>
    request<{ card: DigitalCard }>(`/api/v1/admin/cards/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getAdminProducts: () => request<{ products: ProductItem[] }>('/api/v1/admin/products'),
  updateAdminProduct: (id: string, body: { priceMinor?: number; stockAvailable?: number | null; active?: boolean }) =>
    request<{ product: ProductItem }>(`/api/v1/admin/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getAdminOrders: () => request<{ orders: OrderRecord[] }>('/api/v1/admin/orders'),
  updateAdminOrderStatus: (id: string, status: OrderRecord['status'], note?: string) =>
    request<{ order: OrderRecord }>(`/api/v1/admin/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),
  getAdminPayments: () => request<{ payments: PaymentRecord[] }>('/api/v1/admin/payments'),
  verifyAdminPayment: (id: string, note?: string) =>
    request<{ payment: PaymentRecord }>(`/api/v1/admin/payments/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  rejectAdminPayment: (id: string, reason: string) =>
    request<{ payment: PaymentRecord }>(`/api/v1/admin/payments/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  getAdminSupport: () => request<{ tickets: SupportTicket[] }>('/api/v1/admin/support'),
  replyAdminSupport: (id: string, message: string, status?: SupportTicket['status']) =>
    request<{ ticket: SupportTicket }>(`/api/v1/admin/support/${encodeURIComponent(id)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ message, status }),
    }),
  getAdminAuditLogs: () => request<{ logs: AuditLogEntry[] }>('/api/v1/admin/audit-logs'),
  getAdminSettings: () => request<{ settings: Record<string, unknown> }>('/api/v1/admin/settings'),
  updateAdminSettings: (body: Record<string, unknown>) =>
    request<{ settings: Record<string, unknown> }>('/api/v1/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
};
