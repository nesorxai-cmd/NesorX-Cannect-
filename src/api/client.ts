import type {
  AiBioAnalysisResult,
  BillingCycle,
  CardMessage,
  CardType,
  DigitalCard,
  InvoiceRecord,
  InvoiceSettings,
  InvoiceTemplateId,
  NotificationItem,
  OrderRecord,
  PaymentRecord,
  PlanId,
  ProductItem,
  SubscriptionPlan,
  SubscriptionRecord,
  SupportTicket,
  UpgradeRequest,
  UserAccount,
  AuditLogEntry,
  CrmIntegrationSettings,
  CrmLead,
  PermissionKey,
  TeamTemplate,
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
  getPublicCard: (slug: string, opts?: { soft?: boolean }) =>
    request<{ card: DigitalCard | null; found?: boolean; reason?: 'not_found' | 'private' | 'expired' }>(
      `/api/v1/public/cards/${encodeURIComponent(slug)}${opts?.soft ? '?soft=1' : ''}`,
    ),
  trackCardEvent: (slug: string, event: string) =>
    request<{ ok: boolean }>(`/api/v1/public/cards/${encodeURIComponent(slug)}/track`, {
      method: 'POST',
      body: JSON.stringify({ event }),
    }).catch(() => ({ ok: false })),
  askCardAssistant: (slug: string, message: string, history: Array<{ role: 'user' | 'assistant'; text: string }>) =>
    request<{
      reply: string;
      messageSent?: boolean;
      savedMessage?: {
        id: string;
        cardId: string;
        cardSlug: string;
        cardTitle: string;
        senderName: string;
        senderPhone: string;
        senderEmail?: string;
        message: string;
      };
    }>(`/api/v1/public/cards/${encodeURIComponent(slug)}/assistant`, {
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
  unlockPersonalCard: (slug: string, pin: string) =>
    request<{ ok: boolean; personalInfo: import('../types').PersonalCardInfo }>(
      `/api/v1/public/cards/${encodeURIComponent(slug)}/unlock-personal`,
      {
        method: 'POST',
        body: JSON.stringify({ pin }),
      },
    ),
  submitUpgradeInquiry: (body: {
    name: string;
    email: string;
    phone: string;
    planId: 'pro' | 'business' | 'premium';
    billingCycle: 'monthly' | 'yearly';
    note?: string;
  }) =>
    request<{ ok: boolean; referenceId: string; request?: UpgradeRequest }>('/api/v1/public/upgrade-inquiry', {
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
  checkSlug: (slug: string, excludeId?: string, cardType?: CardType) => {
    const params = new URLSearchParams();
    if (excludeId) params.set('excludeId', excludeId);
    if (cardType) params.set('cardType', cardType);
    const qs = params.toString();
    return request<{ available: boolean; normalized: string; reason?: string }>(
      `/api/v1/cards/check-slug/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`,
    );
  },
  createCard: (body: Partial<DigitalCard>) =>
    request<{ card: DigitalCard }>('/api/v1/cards', { method: 'POST', body: JSON.stringify(body) }),
  createPairedCard: (id: string) =>
    request<{ card: DigitalCard; alreadyExists: boolean }>(
      `/api/v1/cards/${encodeURIComponent(id)}/create-paired`,
      { method: 'POST' },
    ),
  analyzeBio: (body: {
    cardType: CardType;
    fullName?: string;
    jobTitle?: string;
    businessName?: string;
    tagline?: string;
    category?: string;
    services?: string[];
    location?: string;
    currentBio?: string;
    currentBioHi?: string;
    tone: 'professional' | 'friendly' | 'crisp' | 'executive';
    language: 'en' | 'hi' | 'bilingual' | 'hinglish';
    focusNotes?: string;
  }) =>
    request<AiBioAnalysisResult>('/api/v1/ai/analyze-bio', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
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
  syncRestore: (payload: {
    cards?: DigitalCard[];
    cardMessages?: CardMessage[];
    orders?: OrderRecord[];
    supportTickets?: SupportTicket[];
    upgradeRequests?: UpgradeRequest[];
    users?: Array<Partial<UserAccount> & { uid?: string }>;
    subscriptionGrants?: Array<{
      id: string;
      customerEmail: string;
      planId: PlanId;
      billingCycle: BillingCycle;
      status: 'active' | 'expired' | 'cancelled';
      paymentMethod?: 'whatsapp' | 'manual_upi';
      paymentRef?: string;
      amountInr?: number;
      startedAt?: string;
      expiresAt?: string;
      activatedBy?: string;
      updatedAt?: string;
    }>;
  }) =>
    request<{
      ok: boolean;
      restored: {
        cards: number;
        messages: number;
        orders: number;
        tickets: number;
        upgrades: number;
        users?: number;
        payments?: number;
      };
    }>('/api/v1/sync/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyOrders: () => request<{ orders: OrderRecord[] }>('/api/v1/orders'),
  createOrder: (body: { productId: string; quantity: number; shippingAddress: string; notes?: string; idempotencyKey?: string }) =>
    request<{ order: OrderRecord }>('/api/v1/orders', { method: 'POST', body: JSON.stringify(body) }),

  getMySubscription: () => request<{ subscriptions: SubscriptionRecord[]; current: SubscriptionRecord | null }>('/api/v1/subscriptions/me'),
  syncSubscription: (grant: {
    id: string;
    customerEmail: string;
    planId: SubscriptionRecord['planId'];
    billingCycle: SubscriptionRecord['billingCycle'];
    status: SubscriptionRecord['status'];
    paymentMethod?: 'manual_upi' | 'whatsapp' | 'trial';
    paymentRef?: string;
    startedAt: string;
    expiresAt: string;
    updatedAt: string;
  }) =>
    request<{ subscription: SubscriptionRecord }>('/api/v1/subscriptions/sync', {
      method: 'POST',
      body: JSON.stringify({ grant }),
    }),
  startPlanTrial: (planId: 'pro' | 'business' | 'premium') =>
    request<{ subscription: SubscriptionRecord; user: UserAccount }>('/api/v1/subscriptions/trial', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    }),
  getMyUpgrades: () => request<{ upgrades: UpgradeRequest[] }>('/api/v1/upgrades/me'),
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
  getAdminUpgrades: () =>
    request<{ upgrades: UpgradeRequest[] }>('/api/v1/admin/upgrades'),
  updateAdminUpgradeStatus: (
    id: string,
    status: UpgradeRequest['status'],
    adminNote?: string,
    paymentRef?: string,
  ) =>
    request<{
      upgrade: UpgradeRequest;
      activatedForUser?: string | null;
      subscriptionGrant?: {
        id: string;
        customerEmail: string;
        planId: SubscriptionRecord['planId'];
        billingCycle: SubscriptionRecord['billingCycle'];
        status: 'active';
        paymentMethod: 'whatsapp';
        paymentRef?: string;
        amountInr: number;
        startedAt: string;
        expiresAt: string;
        updatedAt: string;
        activatedBy: string;
      } | null;
    }>(`/api/v1/admin/upgrades/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNote, paymentRef }),
    }),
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
        subscriptionRevenueMinor?: number;
        orderRevenueMinor?: number;
        verifiedRevenueMinor: number;
        refundedMinor: number;
        netRecordedRevenueMinor: number;
        pendingPaymentValueMinor: number;
        pendingUpgradeValueMinor?: number;
        pendingReviewCount: number;
        pendingUpgradesCount?: number;
        lastSyncedAt?: string;
      };
      recentAuditLogs: AuditLogEntry[];
    }>('/api/v1/admin/overview'),
  getAdminCustomers: () =>
    request<{
      customers: Array<
        UserAccount & {
          cardCount?: number;
          publishedCardCount?: number;
          orderCount?: number;
          upgradeCount?: number;
          planId?: PlanId;
          subscriptionStatus?: string;
          subscriptionExpiresAt?: string;
        }
      >;
    }>('/api/v1/admin/customers'),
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

  // CRM Leads & AI Networking
  getLeads: () =>
    request<{
      leads: CrmLead[];
      summary: {
        total: number;
        hot: number;
        warm: number;
        cold: number;
        overdue: number;
        dueToday: number;
        whatsappTotal: number;
        pipelineValueInr: number;
        wonValueInr: number;
      };
    }>('/api/v1/leads'),
  createLead: (body: Partial<CrmLead> & { name: string; phone: string }) =>
    request<{ lead: CrmLead }>('/api/v1/leads', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateLead: (id: string, body: Partial<CrmLead>) =>
    request<{ lead: CrmLead }>(`/api/v1/leads/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  trackLeadWhatsApp: (id: string) =>
    request<{ lead: CrmLead }>(`/api/v1/leads/${encodeURIComponent(id)}/track-whatsapp`, {
      method: 'POST',
    }),
  deleteLead: (id: string) =>
    request<{ ok: boolean }>(`/api/v1/leads/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  scanBusinessCard: (body: { imageDataUrl?: string; hintText?: string }) =>
    request<{
      scanned: {
        name: string;
        company: string;
        jobTitle: string;
        phone: string;
        whatsapp: string;
        email: string;
        website: string;
        address: string;
        engine: 'gemini_vision' | 'manual_fallback';
      };
    }>('/api/v1/leads/ai/scan-card', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  enrichLead: (id: string) =>
    request<{ lead: CrmLead }>(`/api/v1/leads/${encodeURIComponent(id)}/ai/enrich`, {
      method: 'POST',
    }),
  qualifyLead: (id: string) =>
    request<{ lead: CrmLead }>(`/api/v1/leads/${encodeURIComponent(id)}/ai/qualify`, {
      method: 'POST',
    }),
  generateLeadFollowUp: (
    id: string,
    body: { channel: 'whatsapp' | 'email' | 'sms'; lang: 'en' | 'hi' | 'hinglish' },
  ) =>
    request<{ draft: { subject?: string; body: string; engine: 'gemini' | 'template' } }>(
      `/api/v1/leads/${encodeURIComponent(id)}/ai/followup`,
      { method: 'POST', body: JSON.stringify(body) },
    ),

  // CRM Integrations (Zoho / HubSpot / Webhook)
  getCrmIntegration: () => request<{ integration: CrmIntegrationSettings }>('/api/v1/integrations/crm'),
  saveCrmIntegration: (body: {
    provider: 'none' | 'zoho' | 'hubspot' | 'webhook';
    webhookUrl: string;
    autoSync: boolean;
    portalId?: string;
  }) =>
    request<{ integration: CrmIntegrationSettings }>('/api/v1/integrations/crm', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  syncCrmIntegration: (leadIds?: string[]) =>
    request<{ ok: boolean; synced: number; status: string }>('/api/v1/integrations/crm/sync', {
      method: 'POST',
      body: JSON.stringify({ leadIds }),
    }),

  // Enterprise Console
  getEnterpriseOverview: () =>
    request<{
      admins: UserAccount[];
      directory: Array<{
        cardId: string;
        slug: string;
        fullName: string;
        jobTitle: string;
        department: string;
        businessName: string;
        email: string;
        phone: string;
        status: DigitalCard['status'];
        templateId: DigitalCard['templateId'];
        ownerEmail: string;
        updatedAt: string;
      }>;
      teamTemplates: TeamTemplate[];
      availablePermissions: PermissionKey[];
      defaultAdminPermissions: PermissionKey[];
    }>('/api/v1/admin/enterprise/overview'),
  addEnterpriseAdmin: (body: {
    fullName: string;
    email: string;
    password: string;
    permissions?: PermissionKey[];
  }) =>
    request<{ admin: UserAccount }>('/api/v1/admin/enterprise/admins', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateEnterpriseAdminPermissions: (id: string, permissions: PermissionKey[]) =>
    request<{ admin: UserAccount }>(
      `/api/v1/admin/enterprise/admins/${encodeURIComponent(id)}/permissions`,
      { method: 'PATCH', body: JSON.stringify({ permissions }) },
    ),
  createTeamTemplate: (body: Omit<TeamTemplate, 'id' | 'createdBy' | 'createdAt'>) =>
    request<{ template: TeamTemplate }>('/api/v1/admin/team-templates', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteTeamTemplate: (id: string) =>
    request<{ ok: boolean }>(`/api/v1/admin/team-templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  bulkCreateCards: (body: {
    rows: Array<{
      fullName: string;
      jobTitle?: string;
      department?: string;
      phone?: string;
      whatsapp?: string;
      email?: string;
      businessName?: string;
      slug?: string;
    }>;
    teamTemplateId?: string;
    publishImmediately?: boolean;
  }) =>
    request<{ createdCount: number; cards: DigitalCard[] }>('/api/v1/admin/cards/bulk', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Automated Invoices & 10-Template Billing System
  getPublicInvoiceSettings: () =>
    request<{ settings: InvoiceSettings }>('/api/v1/public/invoice-settings'),
  getMyInvoices: () =>
    request<{ invoices: InvoiceRecord[]; settings: InvoiceSettings }>('/api/v1/invoices/me'),
  getAdminInvoices: () =>
    request<{ invoices: InvoiceRecord[]; settings: InvoiceSettings; backfilled: number }>('/api/v1/admin/invoices'),
  updateInvoiceSettings: (body: Partial<InvoiceSettings> & { applyToExisting?: boolean }) =>
    request<{ settings: InvoiceSettings; appliedCount: number }>('/api/v1/admin/invoice-settings', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  generateManualInvoice: (body: {
    customerEmail: string;
    customerName: string;
    customerPhone?: string;
    customerBusiness?: string;
    customerAddress?: string;
    customerGstin?: string;
    itemDescription: string;
    itemSubtext?: string;
    qty: number;
    unitPriceInr: number;
    discountInr?: number;
    paymentMethod: 'whatsapp' | 'manual_upi' | 'bank_transfer';
    paymentRef?: string;
    notes?: string;
    templateId?: InvoiceTemplateId;
  }) =>
    request<{ invoice: InvoiceRecord }>('/api/v1/admin/invoices/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
