import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  CreditCard,
  Crown,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  HelpCircle,
  LayoutDashboard,
  Link2,
  LogOut,
  RefreshCw,
  Mail,
  MessageCircle,
  Package,
  Phone,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Users,
  XCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  isCloudSyncActive,
  loadAllCardsFromCloudForAdmin,
  loadAllOrdersFromCloudForAdmin,
  loadAllSubscriptionGrantsFromCloudForAdmin,
  loadAllSupportTicketsFromCloudForAdmin,
  loadAllUpgradeRequestsFromCloudForAdmin,
  loadAllUsersFromCloudForAdmin,
  mergeCardsByNewest,
  mergeRecordsByNewest,
  mergeUpgradeRequestsByNewest,
  saveSubscriptionGrantToCloud,
  updateCardStatusInCloud,
  updateOrderStatusInCloud,
  updateSupportTicketInCloud,
  updateUpgradeRequestStatusInCloud,
  type SubscriptionGrant,
} from '../../services/firestoreSync';
import { useApp } from '../../contexts/AppContext';
import type {
  AuditLogEntry,
  DigitalCard,
  OrderRecord,
  OrderStatus,
  PaymentRecord,
  PlanId,
  ProductItem,
  SupportTicket,
  UpgradeRequest,
  UpgradeRequestStatus,
  UserAccount,
} from '../../types';

type AdminCustomerSummary = UserAccount & {
  cardCount?: number;
  publishedCardCount?: number;
  orderCount?: number;
  upgradeCount?: number;
  planId?: PlanId;
  subscriptionStatus?: string;
  subscriptionExpiresAt?: string;
};
import { formatInrFromMinor } from '../../utils/cardLogic';
import { AssistantFab } from '../../components/ui/AssistantFab';
import type { AssistantMessage } from '../../components/ui/AssistantWidget';
import { EnterpriseConsoleView } from './EnterpriseConsoleView';
import { AdminInvoicesView } from './AdminInvoicesView';
import { PageTransition } from '../../components/animations/PageTransition';

type AdminInquiry = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  message: string;
  createdAt: string;
};

const ADMIN_NAV = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
  { to: '/admin/payments', label: 'UPI Verification Queue', icon: FileCheck2 },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/admin/upgrades', label: 'Plan Upgrades', icon: Crown },
  { to: '/admin/invoices', label: 'Invoices & Templates', icon: FileText },
  { to: '/admin/products', label: 'Products & Inventory', icon: Package },
  { to: '/admin/cards', label: 'Digital Cards', icon: CreditCard },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/admin/enterprise', label: 'Enterprise', icon: Building2 },
  { to: '/admin/support', label: 'Support & Inquiries', icon: HelpCircle },
  { to: '/admin/settings', label: 'Audit, Settings & Health', icon: Settings },
];

const ORDER_NEXT_STATES: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled', 'refunded'],
  processing: ['ready_for_dispatch', 'cancelled'],
  ready_for_dispatch: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: [],
};

export function AdminDashboard() {
  const { user, logout, notify } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<Awaited<ReturnType<typeof api.getAdminOverview>> | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [upgrades, setUpgrades] = useState<UpgradeRequest[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [cards, setCards] = useState<DigitalCard[]>([]);
  const [customers, setCustomers] = useState<AdminCustomerSummary[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [inquiries, setInquiries] = useState<AdminInquiry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [health, setHealth] = useState<Awaited<ReturnType<typeof api.getHealth>> | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAdminData = useCallback(async () => {
    try {
      const [ov, pay, ord, upg, prod, crd, cust, tkt, inq, aud, setRes, hlth] = await Promise.all([
        api.getAdminOverview().catch(() => null),
        api.getAdminPayments().catch(() => ({ payments: [] as PaymentRecord[] })),
        api.getAdminOrders().catch(() => ({ orders: [] as OrderRecord[] })),
        api.getAdminUpgrades().catch(() => ({ upgrades: [] as UpgradeRequest[] })),
        api.getAdminProducts().catch(() => ({ products: [] as ProductItem[] })),
        api.getAdminCards().catch(() => ({ cards: [] as DigitalCard[] })),
        api.getAdminCustomers().catch(() => ({ customers: [] as AdminCustomerSummary[] })),
        api.getAdminSupport().catch(() => ({ tickets: [] as SupportTicket[] })),
        api.getAdminInquiries().catch(() => ({ inquiries: [] as AdminInquiry[] })),
        api.getAdminAuditLogs().catch(() => ({ logs: [] as AuditLogEntry[] })),
        api.getAdminSettings().catch(() => ({ settings: {} as Record<string, unknown> })),
        api.getHealth().catch(() => null),
      ]);
      if (ov) setOverview(ov);
      setPayments(pay.payments);
      let mergedOrders = ord.orders;
      let mergedTickets = tkt.tickets;
      let mergedUpgrades = upg.upgrades;
      setProducts(prod.products);
      let mergedCards = crd.cards;
      let mergedCustomers: AdminCustomerSummary[] = cust.customers;
      if (isCloudSyncActive()) {
        const [cloudCards, cloudOrders, cloudTickets, cloudUpgrades, cloudUsers, cloudGrants] = await Promise.all([
          loadAllCardsFromCloudForAdmin().catch(() => []),
          loadAllOrdersFromCloudForAdmin().catch(() => []),
          loadAllSupportTicketsFromCloudForAdmin().catch(() => []),
          loadAllUpgradeRequestsFromCloudForAdmin().catch(() => []),
          loadAllUsersFromCloudForAdmin().catch(() => []),
          loadAllSubscriptionGrantsFromCloudForAdmin().catch(() => []),
        ]);

        const missingCards = cloudCards.filter((cc) => {
          const sc = crd.cards.find((c) => c.id === cc.id);
          return !sc || (Date.parse(cc.updatedAt) || 0) > (Date.parse(sc.updatedAt) || 0);
        });
        const missingOrders = cloudOrders.filter((co) => {
          const so = ord.orders.find((o) => o.id === co.id);
          return !so || (Date.parse(co.updatedAt) || 0) > (Date.parse(so.updatedAt) || 0);
        });
        const missingTickets = cloudTickets.filter((ct) => {
          const st = tkt.tickets.find((t) => t.id === ct.id);
          return !st || (Date.parse(ct.updatedAt) || 0) > (Date.parse(st.updatedAt) || 0);
        });
        const missingUpgrades = cloudUpgrades.filter((cu) => {
          const su = upg.upgrades.find((u) => u.id === cu.id);
          return !su || (Date.parse(cu.updatedAt) || 0) > (Date.parse(su.updatedAt) || 0);
        });
        const usersToSync = cloudUsers.filter((cu) => {
          const emailLower = cu.email.trim().toLowerCase();
          if (!emailLower || emailLower === 'nesorx.ai@gmail.com') return false;
          const sc = cust.customers.find(
            (u) => u.email.toLowerCase() === emailLower || (cu.uid && u.googleUid === cu.uid),
          );
          if (!sc) return true;
          return (
            (!sc.phone && Boolean(cu.phone)) ||
            (!sc.businessName && Boolean(cu.businessName)) ||
            (!sc.avatarUrl && Boolean(cu.avatarUrl)) ||
            (!sc.googleUid && Boolean(cu.uid)) ||
            (Date.parse(cu.lastLoginAt || '') || 0) > (Date.parse(sc.lastLoginAt || '') || 0)
          );
        });

        const activatedUpgradesMissingPay = cloudUpgrades.filter(
          (cu) =>
            cu.status === 'activated' &&
            !pay.payments.some(
              (p) =>
                p.targetType === 'subscription' &&
                (p.targetId === cu.id ||
                  (Boolean(cu.paymentRef) && p.upiReference.toLowerCase() === String(cu.paymentRef).toLowerCase())),
            ),
        );
        const grantsMissingPay = cloudGrants.filter(
          (cg) =>
            cg.planId !== 'free' &&
            cg.status !== 'cancelled' &&
            !pay.payments.some(
              (p) =>
                p.targetType === 'subscription' &&
                (p.targetId === cg.id ||
                  (Boolean(cg.paymentRef) && p.upiReference.toLowerCase() === String(cg.paymentRef).toLowerCase())),
            ),
        );

        if (
          missingCards.length > 0 ||
          missingOrders.length > 0 ||
          missingTickets.length > 0 ||
          missingUpgrades.length > 0 ||
          usersToSync.length > 0 ||
          activatedUpgradesMissingPay.length > 0 ||
          grantsMissingPay.length > 0
        ) {
          await api
            .syncRestore({
              cards: missingCards,
              orders: missingOrders,
              supportTickets: missingTickets,
              upgradeRequests: [...missingUpgrades, ...activatedUpgradesMissingPay.filter((a) => !missingUpgrades.some((m) => m.id === a.id))],
              users: usersToSync,
              subscriptionGrants: grantsMissingPay,
            })
            .catch(() => {});
          const [refreshedOv, refreshedPay, refreshedCust] = await Promise.all([
            api.getAdminOverview().catch(() => null),
            api.getAdminPayments().catch(() => null),
            usersToSync.length > 0 || missingCards.length > 0 || missingOrders.length > 0
              ? api.getAdminCustomers().catch(() => null)
              : Promise.resolve(null),
          ]);
          if (refreshedOv) setOverview(refreshedOv);
          if (refreshedPay) setPayments(refreshedPay.payments);
          if (refreshedCust) mergedCustomers = refreshedCust.customers;
        }

        if (cloudCards.length > 0) mergedCards = mergeCardsByNewest(crd.cards, cloudCards);
        if (cloudOrders.length > 0) mergedOrders = mergeRecordsByNewest(ord.orders, cloudOrders);
        if (cloudTickets.length > 0) mergedTickets = mergeRecordsByNewest(tkt.tickets, cloudTickets);
        if (cloudUpgrades.length > 0) mergedUpgrades = mergeUpgradeRequestsByNewest(upg.upgrades, cloudUpgrades);
      }
      setOrders(mergedOrders);
      setUpgrades(mergedUpgrades);
      setCards(mergedCards);
      setCustomers(mergedCustomers);
      setTickets(mergedTickets);
      setInquiries(inq.inquiries);
      setAuditLogs(aud.logs);
      setSettings(setRes.settings);
      setHealth(hlth);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load admin workspace.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  // Auto-refresh Admin Overview (profit/revenue) & Registered Customers live
  useEffect(() => {
    const isOverview = location.pathname === '/admin' || location.pathname === '/admin/';
    const isCustomers = location.pathname.startsWith('/admin/customers');
    if (!isOverview && !isCustomers) return;
    const timer = window.setInterval(() => {
      void loadAdminData();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [location.pathname, loadAdminData]);

  const pendingReviews = payments.filter((p) => p.status === 'under_review').length;
  const pendingUpgrades = upgrades.filter((u) => u.status === 'pending').length;

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Mobile Admin Navigation (< lg) */}
      <div className="mb-6 space-y-3 lg:hidden">
        <div className="flex items-center justify-between rounded-2xl border border-black/10 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#111524]">
          <div>
            <span className="font-mono-data text-[11px] font-semibold uppercase text-[#4F46E5] dark:text-[#818CF8]">
              {user?.role === 'super_admin' ? 'Super Admin' : 'Admin'}
            </span>
            <p className="text-sm font-bold">{user?.fullName}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign Out"
            className="rounded-lg border border-red-500/20 p-2 text-red-500"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        <nav aria-label="Mobile admin console navigation" className="flex gap-2 overflow-x-auto pb-1">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? location.pathname === item.to
              : location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap ${
                  active
                    ? 'bg-[#4F46E5] text-white'
                    : 'border border-black/10 bg-white text-zinc-700 dark:border-white/10 dark:bg-[#111524] dark:text-zinc-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
                {item.to === '/admin/upgrades' && pendingUpgrades > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono-data text-[10px] font-bold ${
                      active ? 'bg-white/25 text-white' : 'bg-[#4F46E5] text-white'
                    }`}
                  >
                    {pendingUpgrades}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block lg:col-span-3">
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <div className="border-b border-black/10 pb-4 dark:border-white/10">
              <div className="flex items-center gap-2 text-[#4F46E5] dark:text-[#818CF8]">
                <ShieldCheck className="h-4 w-4" />
                <span className="font-mono-data text-[11px] font-semibold uppercase">
                  {user?.role === 'super_admin' ? 'Super Admin' : 'Admin'}
                </span>
              </div>
              <p className="mt-1 text-sm font-bold">{user?.fullName}</p>
              <p className="truncate text-xs text-zinc-500">{user?.email}</p>
            </div>

            <nav aria-label="Admin console navigation" className="mt-4 flex flex-col gap-1">
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                const active = item.exact
                  ? location.pathname === item.to
                  : location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex min-h-[42px] items-center justify-between rounded-xl px-3 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#4F46E5] text-white'
                        : 'text-zinc-700 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.to === '/admin/payments' && pendingReviews > 0 && (
                      <span className="rounded-full bg-white/20 px-1.5 py-0.5 font-mono-data text-[10px]">
                        {pendingReviews}
                      </span>
                    )}
                    {item.to === '/admin/upgrades' && pendingUpgrades > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono-data text-[10px] font-bold ${
                          active ? 'bg-white/25 text-white' : 'bg-[#4F46E5] text-white'
                        }`}
                      >
                        {pendingUpgrades}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-4 border-t border-black/10 pt-4 dark:border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-[40px] w-full items-center gap-2 rounded-xl px-3 text-xs font-medium text-red-500 hover:bg-red-500/10"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <div className="lg:col-span-9">
          {loading || !overview ? (
            <div className="flex min-h-[40vh] items-center justify-center rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#111524]">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#4F46E5] border-t-transparent" />
            </div>
          ) : (
            <Routes>
              <Route
                index
                element={
                  <AdminOverviewView
                    overview={overview}
                    inquiriesCount={inquiries.length}
                    pendingUpgradesCount={pendingUpgrades}
                    onSyncCloud={loadAdminData}
                  />
                }
              />
              <Route path="assistant" element={<Navigate to="/admin" replace />} />
              <Route
                path="payments"
                element={<AdminPaymentsView payments={payments} onReload={loadAdminData} />}
              />
              <Route
                path="orders"
                element={<AdminOrdersView orders={orders} onReload={loadAdminData} />}
              />
              <Route
                path="upgrades"
                element={<AdminUpgradesView upgrades={upgrades} onReload={loadAdminData} />}
              />
              <Route path="invoices" element={<AdminInvoicesView />} />
              <Route
                path="products"
                element={<AdminProductsView products={products} onReload={loadAdminData} />}
              />
              <Route
                path="cards"
                element={<AdminCardsView cards={cards} onReload={loadAdminData} />}
              />
              <Route
                path="customers"
                element={<AdminCustomersView customers={customers} onReload={loadAdminData} />}
              />
              <Route path="enterprise" element={<EnterpriseConsoleView />} />
              <Route
                path="support"
                element={<AdminSupportView tickets={tickets} inquiries={inquiries} onReload={loadAdminData} />}
              />
              <Route
                path="settings"
                element={
                  <AdminSettingsView
                    auditLogs={auditLogs}
                    settings={settings}
                    health={health}
                    onReload={loadAdminData}
                  />
                }
              />
            </Routes>
          )}
        </div>
      </div>

      <AssistantFab
        title="NESORX Admin Copilot"
        subtitle="Full live platform snapshot"
        placeholder="Ask about revenue, users, cards, or orders..."
        welcomeMessage="Hi! I have the live snapshot of users, cards, QR scans, orders, revenue, stock, tickets, and upgrade requests. What should we check?"
        quickPrompts={[
          'Give full platform summary',
          'Show top cards by QR scans',
          'List recent Pro upgrade requests',
          'Draft follow-up WhatsApp for latest inquiry',
        ]}
        onSendMessage={async (message: string, history: AssistantMessage[]) => {
          const res = await api.askAdminAssistant(
            message,
            history.map((m) => ({ role: m.role, text: m.content })),
          );
          return res.reply;
        }}
        maxHeightClass="max-h-[340px]"
      />
    </div>
  );
}

function AdminOverviewView({
  overview,
  inquiriesCount,
  pendingUpgradesCount,
  onSyncCloud,
}: {
  overview: Awaited<ReturnType<typeof api.getAdminOverview>>;
  inquiriesCount: number;
  pendingUpgradesCount: number;
  onSyncCloud: () => Promise<void>;
}) {
  const [syncing, setSyncing] = useState(false);
  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await onSyncCloud();
    } finally {
      setSyncing(false);
    }
  };
  const fin = overview.financials;
  const subRev = fin.subscriptionRevenueMinor ?? 0;
  const ordRev = fin.orderRevenueMinor ?? 0;
  const pendingPipelineMinor = (fin.pendingPaymentValueMinor || 0) + (fin.pendingUpgradeValueMinor || 0);
  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Platform Operations Overview</h1>
            <p className="text-xs text-zinc-500">
              Auto-synced profit, revenue, cards, customers,{' '}
              <Link to="/admin/upgrades" className="font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline">
                {pendingUpgradesCount} pending plan upgrade{pendingUpgradesCount === 1 ? '' : 's'}
              </Link>
              , and {inquiriesCount} contact inquiries.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleManualSync}
              disabled={syncing}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-black/15 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-[#4F46E5]/50 disabled:opacity-60 dark:border-white/15 dark:bg-[#111524] dark:text-zinc-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync Cloud Profit'}</span>
            </button>
          </div>
        </div>

        {/* Auto-Synced Cloud Profit & Revenue Ledger Summary */}
        <div className="rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-indigo-500/[0.06] via-white to-teal-500/[0.05] p-5 dark:border-indigo-400/20 dark:from-indigo-500/[0.12] dark:via-[#111524] dark:to-teal-500/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3 dark:border-white/10">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Profit &amp; Revenue (Cloud Auto-Sync)
              </h2>
            </div>
            <span className="font-mono-data text-[11px] text-zinc-500 dark:text-zinc-400">
              {fin.lastSyncedAt ? `Synced ${new Date(fin.lastSyncedAt).toLocaleTimeString()}` : 'Auto-updating every 20s'}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs text-zinc-500">Net Profit / Revenue</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatInrFromMinor(fin.netRecordedRevenueMinor)}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Refunded: {formatInrFromMinor(fin.refundedMinor)}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Subscriptions Revenue</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-indigo-600 dark:text-indigo-400">
                {formatInrFromMinor(subRev)}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                {overview.subscriptions.active} active paid plans
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">NFC &amp; Card Orders</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-teal-600 dark:text-teal-400">
                {formatInrFromMinor(ordRev)}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                {overview.orders.delivered} delivered / {overview.orders.total} total
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Pending Pipeline</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-amber-600 dark:text-amber-400">
                {formatInrFromMinor(pendingPipelineMinor)}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                {fin.pendingReviewCount} UPI · {fin.pendingUpgradesCount ?? pendingUpgradesCount} upgrades
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-xs text-zinc-500">Gross Verified Revenue</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
              {formatInrFromMinor(fin.verifiedRevenueMinor)}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Auto-summed from payments, upgrades &amp; orders
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-xs text-zinc-500">Pending UPI Review</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-amber-500">
              {formatInrFromMinor(fin.pendingPaymentValueMinor)}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {fin.pendingReviewCount} awaiting verification
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-xs text-zinc-500">Published Cards</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{overview.cards.published}</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {overview.cards.total} total ({overview.cards.draft} drafts)
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-xs text-zinc-500">Customers &amp; Orders</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{overview.customers.total}</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {overview.orders.pending} pending orders / {overview.orders.total} total
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#111524]">
          <h2 className="text-base font-bold">Recent Audit Logs</h2>
          <div className="mt-4 divide-y divide-black/10 text-xs dark:divide-white/10">
            {overview.recentAuditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-mono-data font-semibold text-[#4F46E5] dark:text-[#818CF8]">{log.action}</span>
                  <span className="mx-2 text-zinc-400">·</span>
                  <span className="text-zinc-600 dark:text-zinc-300">
                    {log.resourceType} ({log.resourceId})
                  </span>
                </div>
                <span className="font-mono-data text-zinc-500">
                  {log.actorRole} · {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PageTransition>
  );
}

function AdminPaymentsView({
  payments,
  onReload,
}: {
  payments: PaymentRecord[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();
  const [statusFilter, setStatusFilter] = useState<'all' | 'under_review' | 'verified' | 'rejected'>('all');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const filteredPayments =
    statusFilter === 'all' ? payments : payments.filter((p) => p.status === statusFilter);

  const handleVerify = async (id: string) => {
    try {
      await api.verifyAdminPayment(id, 'Verified against NesorX UPI statement');
      notify('Payment verified, plan activated & official invoice generated automatically.', 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Verification failed.', 'error');
    }
  };

  const handleReject = async (e: FormEvent) => {
    e.preventDefault();
    if (!rejectingId) return;
    try {
      await api.rejectAdminPayment(rejectingId, rejectReason);
      notify('Payment rejected with reason recorded.', 'info');
      setRejectingId(null);
      setRejectReason('');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Rejection failed.', 'error');
    }
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold">Manual UPI Payment Verification Queue</h1>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${payments.length})` },
                { id: 'under_review', label: `Under Review (${payments.filter((p) => p.status === 'under_review').length})` },
                { id: 'verified', label: `Verified (${payments.filter((p) => p.status === 'verified').length})` },
                { id: 'rejected', label: `Rejected (${payments.filter((p) => p.status === 'rejected').length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#4F46E5] text-white'
                    : 'border border-black/10 bg-white text-zinc-600 dark:border-white/10 dark:bg-[#111524] dark:text-zinc-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {rejectingId && (
          <form
            onSubmit={handleReject}
            className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 space-y-3"
          >
            <p className="text-xs font-bold text-red-500">Reject Payment {rejectingId}</p>
            <input
              type="text"
              required
              minLength={4}
              placeholder="Mandatory rejection reason (visible to customer)…"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="h-10 w-full rounded-xl border border-red-500/30 bg-white px-3 text-sm dark:bg-[#090B12]"
            />
            <div className="flex gap-2">
              <button type="submit" className="rounded-lg bg-red-500 px-3.5 py-1.5 text-xs font-semibold text-white">
                Confirm Rejection
              </button>
              <button type="button" onClick={() => setRejectingId(null)} className="px-3 text-xs text-zinc-500">
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {filteredPayments.length === 0 ? (
            <div className="rounded-2xl border border-black/10 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#111524]">
              No matching manual UPI submissions found.
            </div>
          ) : (
            filteredPayments.map((pay) => (
              <div
                key={pay.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-data text-xs font-bold">{pay.id}</span>
                    <span className="font-mono-data rounded bg-black/5 px-2 py-0.5 text-[11px] uppercase dark:bg-white/10">
                      {pay.status}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold">
                    {pay.customerName} · {pay.targetType} {pay.planId ? `(${pay.planId} ${pay.billingCycle})` : pay.targetId}
                  </p>
                  <p className="font-mono-data text-xs text-zinc-500">
                    UTR: {pay.upiReference} {pay.proofNote ? `· ${pay.proofNote}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-lg font-extrabold tabular-nums">
                    {formatInrFromMinor(pay.amountMinor)}
                  </span>
                  {pay.status === 'under_review' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleVerify(pay.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingId(pay.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-semibold text-red-500"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </PageTransition>
  );
}

function AdminOrdersView({
  orders,
  onReload,
}: {
  orders: OrderRecord[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();

  const handleAdvance = async (id: string, status: OrderStatus) => {
    try {
      const res = await api.updateAdminOrderStatus(id, status);
      if (isCloudSyncActive() && res.order) {
        await updateOrderStatusInCloud(res.order).catch(() => {});
      }
      notify(`Order updated to ${status.replace(/_/g, ' ')}.`, 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Physical Card Orders</h1>
        {orders.length === 0 ? (
          <div className="rounded-2xl border border-black/10 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#111524]">
            No hardware orders placed yet.
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((ord) => {
              const allowedNext = ORDER_NEXT_STATES[ord.status] || [];
              return (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]"
                >
                  <div>
                    <p className="font-mono-data text-xs font-bold">
                      {ord.id} · {ord.status.replace(/_/g, ' ').toUpperCase()}
                    </p>
                    <p className="mt-1 text-sm font-semibold">
                      {ord.customerName} — {ord.productName} × {ord.quantity}
                    </p>
                    <p className="text-xs text-zinc-500">{ord.shippingAddress}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-2 text-base font-bold tabular-nums">
                      {formatInrFromMinor(ord.totalPriceMinor)}
                    </span>
                    {allowedNext.map((nextState) => (
                      <button
                        key={nextState}
                        type="button"
                        onClick={() => handleAdvance(ord.id, nextState)}
                        className="rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium capitalize hover:border-[#4F46E5] dark:border-white/15"
                      >
                        → {nextState.replace(/_/g, ' ')}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageTransition>
  );
}

function AdminUpgradesView({
  upgrades,
  onReload,
}: {
  upgrades: UpgradeRequest[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | UpgradeRequestStatus>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [paymentRefDrafts, setPaymentRefDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setNoteDrafts((prev) => {
      const next = { ...prev };
      for (const req of upgrades) {
        if (next[req.id] === undefined) {
          next[req.id] = req.adminNote || '';
        }
      }
      return next;
    });
    setPaymentRefDrafts((prev) => {
      const next = { ...prev };
      for (const req of upgrades) {
        if (next[req.id] === undefined) {
          next[req.id] = req.paymentRef || '';
        }
      }
      return next;
    });
  }, [upgrades]);

  const counts = {
    pending: upgrades.filter((u) => u.status === 'pending').length,
    contacted: upgrades.filter((u) => u.status === 'contacted').length,
    activated: upgrades.filter((u) => u.status === 'activated').length,
    cancelled: upgrades.filter((u) => u.status === 'cancelled').length,
  };

  const pipelineValueInr = upgrades
    .filter((u) => u.status === 'pending' || u.status === 'contacted')
    .reduce((sum, u) => sum + (Number(u.amountInr) || 0), 0);

  const filtered = upgrades.filter((req) => {
    if (statusFilter !== 'all' && req.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      req.id.toLowerCase().includes(q) ||
      req.name.toLowerCase().includes(q) ||
      req.email.toLowerCase().includes(q) ||
      req.phone.toLowerCase().includes(q) ||
      req.planId.toLowerCase().includes(q) ||
      req.billingCycle.toLowerCase().includes(q) ||
      (req.note || '').toLowerCase().includes(q) ||
      (req.adminNote || '').toLowerCase().includes(q) ||
      (req.paymentRef || '').toLowerCase().includes(q)
    );
  });

  const handleUpdate = async (req: UpgradeRequest, nextStatus: UpgradeRequestStatus) => {
    setBusyId(req.id);
    const adminNote = (noteDrafts[req.id] ?? req.adminNote ?? '').trim();
    const paymentRef = (paymentRefDrafts[req.id] ?? req.paymentRef ?? '').trim() || undefined;
    try {
      const res = await api
        .updateAdminUpgradeStatus(req.id, nextStatus, adminNote, paymentRef)
        .catch((err) => {
          if (isCloudSyncActive()) return null;
          throw err;
        });

      let cloudGrantSaved = false;
      if (isCloudSyncActive()) {
        await updateUpgradeRequestStatusInCloud(req.id, nextStatus, adminNote, paymentRef).catch(() => {});
        if (nextStatus === 'activated') {
          const now = new Date();
          const ends = new Date(now);
          ends.setDate(ends.getDate() + (req.billingCycle === 'yearly' ? 365 : 30));
          const grant: SubscriptionGrant = res?.subscriptionGrant || {
            id: `subgrant_${req.id}`,
            customerEmail: req.email.trim().toLowerCase(),
            planId: req.planId,
            billingCycle: req.billingCycle,
            amountInr: req.amountInr,
            status: 'active',
            paymentMethod: 'whatsapp',
            paymentRef: paymentRef || `WA-${req.id}`,
            startedAt: now.toISOString(),
            expiresAt: ends.toISOString(),
            activatedBy: 'nesorx.ai@gmail.com',
            updatedAt: now.toISOString(),
          };
          cloudGrantSaved = await saveSubscriptionGrantToCloud(grant);
        }
      }

      if (nextStatus === 'activated') {
        notify(
          cloudGrantSaved
            ? `WhatsApp payment confirmed! ${req.planId.toUpperCase()} (${req.billingCycle}) activated & invoice auto-generated for ${req.email}.`
            : res?.activatedForUser
              ? `Payment confirmed, ${req.planId.toUpperCase()} activated & invoice generated for ${res.activatedForUser}!`
              : `Payment confirmed for ${req.email}. Their ${req.planId.toUpperCase()} plan activates automatically when they sign in.`,
          'success',
        );
      } else {
        notify(`Upgrade request updated to ${nextStatus}.`, 'success');
      }
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update upgrade request.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const statusBadgeClass = (status: UpgradeRequestStatus) => {
    switch (status) {
      case 'pending':
        return 'border-amber-500/30 bg-amber-500/15 text-amber-600 dark:text-amber-400';
      case 'contacted':
        return 'border-sky-500/30 bg-sky-500/15 text-sky-600 dark:text-sky-400';
      case 'activated':
        return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
      case 'cancelled':
        return 'border-red-500/30 bg-red-500/15 text-red-600 dark:text-red-400';
    }
  };

  const cleanWaPhone = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '');
    if (digits.length === 10) return `91${digits}`;
    return digits;
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Plan Upgrade Requests</h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
            <Cloud className="h-3.5 w-3.5 text-emerald-500" />
            <span>Every customer plan upgrade request with full details — synced across updates.</span>
          </p>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-xs text-zinc-500">Pending</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-amber-500">{counts.pending}</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-xs text-zinc-500">Contacted</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-sky-500">{counts.contacted}</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-xs text-zinc-500">Activated</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-500">{counts.activated}</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-xs text-zinc-500">Pipeline Value</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">
              ₹{pipelineValueInr.toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        {/* Search & Status Filters */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              placeholder="Search by name, email, phone, plan, ref ID, or note…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-full rounded-xl border border-black/15 bg-white pl-9 pr-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${upgrades.length})` },
                { id: 'pending', label: `Pending (${counts.pending})` },
                { id: 'contacted', label: `Contacted (${counts.contacted})` },
                { id: 'activated', label: `Activated (${counts.activated})` },
                { id: 'cancelled', label: `Cancelled (${counts.cancelled})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[#4F46E5] text-white'
                    : 'border border-black/10 bg-white text-zinc-600 dark:border-white/10 dark:bg-[#111524] dark:text-zinc-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-black/10 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#111524]">
            {upgrades.length === 0
              ? 'No plan upgrade requests submitted yet. When a customer requests a plan upgrade, all their details will appear here.'
              : 'No upgrade requests match your current search or filter.'}
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((req) => {
              const waNumber = cleanWaPhone(req.phone);
              const waText = encodeURIComponent(
                `Hi ${req.name}, this is NESORX regarding your ${req.planId.toUpperCase()} (${req.billingCycle}) plan upgrade request (${req.id}).`,
              );
              const mailSubject = encodeURIComponent(
                `NESORX ${req.planId.toUpperCase()} Plan Upgrade — ${req.id}`,
              );
              const isBusy = busyId === req.id;

              return (
                <div
                  key={req.id}
                  className="space-y-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]"
                >
                  {/* Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-data text-xs font-bold text-zinc-900 dark:text-white">
                          {req.id}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono-data text-[10px] font-semibold uppercase ${statusBadgeClass(req.status)}`}
                        >
                          {req.status}
                        </span>
                        <span className="rounded-full bg-[#4F46E5]/15 px-2.5 py-0.5 font-mono-data text-[10px] font-bold uppercase text-[#4F46E5] dark:text-[#818CF8]">
                          {req.planId} · {req.billingCycle}
                        </span>
                        {req.customerId && (
                          <span className="rounded-full border border-black/10 bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                            Registered User
                          </span>
                        )}
                      </div>
                      <p className="text-base font-bold text-zinc-900 dark:text-white">{req.name}</p>
                      <p className="text-xs text-zinc-500">
                        Submitted {new Date(req.createdAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                        Plan Amount
                      </p>
                      <p className="text-xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
                        ₹{Number(req.amountInr || 0).toLocaleString('en-IN')}
                      </p>
                      <p className="text-[11px] capitalize text-zinc-500">{req.billingCycle} billing</p>
                    </div>
                  </div>

                  {/* Submitted Contact Details Grid */}
                  <div className="grid grid-cols-1 gap-2 rounded-xl border border-black/10 bg-zinc-50 p-3 text-xs sm:grid-cols-2 dark:border-white/10 dark:bg-[#090B12]">
                    <div>
                      <span className="text-[11px] text-zinc-500">Email Address</span>
                      <p className="mt-0.5 font-medium break-all text-zinc-900 dark:text-zinc-100">
                        {req.email}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-500">Phone / WhatsApp</span>
                      <p className="mt-0.5 font-mono-data font-medium text-zinc-900 dark:text-zinc-100">
                        {req.phone}
                      </p>
                    </div>
                  </div>

                  {/* Full Note Submitted by Customer */}
                  {req.note && (
                    <div className="rounded-xl border border-[#4F46E5]/20 bg-[#4F46E5]/5 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4F46E5] dark:text-[#818CF8]">
                        Customer Details / Note
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                        {req.note}
                      </p>
                    </div>
                  )}

                  {/* Quick Contact Links */}
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`tel:${req.phone}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-[#4F46E5] dark:border-white/15 dark:text-zinc-200"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>Call</span>
                    </a>
                    {waNumber && (
                      <a
                        href={`https://wa.me/${waNumber}?text=${waText}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    <a
                      href={`mailto:${req.email}?subject=${mailSubject}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-[#4F46E5] dark:border-white/15 dark:text-zinc-200"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Email</span>
                    </a>
                  </div>

                  {/* Admin Note + WhatsApp Payment Ref + Status Transition Actions */}
                  <div className="space-y-3 border-t border-black/10 pt-3 dark:border-white/10">
                    {req.status === 'activated' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <CheckCircle2 className="h-4 w-4" />
                          Payment Confirmed • Active ({req.planId.toUpperCase()})
                        </span>
                        {req.paymentRef && (
                          <span className="font-mono-data text-[11px] font-semibold">
                            Ref: {req.paymentRef}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                      <input
                        type="text"
                        placeholder="WhatsApp Payment Ref / UTR (optional)"
                        value={paymentRefDrafts[req.id] ?? req.paymentRef ?? ''}
                        onChange={(e) => setPaymentRefDrafts((d) => ({ ...d, [req.id]: e.target.value }))}
                        className="h-9 rounded-lg border border-black/15 bg-transparent px-3 text-xs font-mono-data outline-none focus:border-[#4F46E5] sm:col-span-4 dark:border-white/15"
                      />
                      <input
                        type="text"
                        placeholder="Admin note (follow-up date, call summary)…"
                        value={noteDrafts[req.id] ?? req.adminNote ?? ''}
                        onChange={(e) => setNoteDrafts((d) => ({ ...d, [req.id]: e.target.value }))}
                        className="h-9 rounded-lg border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] sm:col-span-6 dark:border-white/15"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUpdate(req, req.status)}
                        className="h-9 rounded-lg border border-black/15 px-3 text-xs font-semibold hover:border-[#4F46E5] disabled:opacity-50 sm:col-span-2 dark:border-white/15"
                      >
                        Save Note
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {req.status === 'pending' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdate(req, 'contacted')}
                          className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-600 hover:bg-sky-500/20 disabled:opacity-50 dark:text-sky-400"
                        >
                          Mark Contacted
                        </button>
                      )}
                      {req.status !== 'activated' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdate(req, 'activated')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Confirm Payment & Activate Plan</span>
                        </button>
                      )}
                      {req.status !== 'cancelled' && req.status !== 'activated' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdate(req, 'cancelled')}
                          className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/10 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      )}
                      {(req.status === 'cancelled' || req.status === 'contacted') && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdate(req, 'pending')}
                          className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium hover:border-[#4F46E5] disabled:opacity-50 dark:border-white/15"
                        >
                          Reopen as Pending
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageTransition>
  );
}

function AdminProductsView({
  products,
  onReload,
}: {
  products: ProductItem[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    const nextPrices: Record<string, string> = {};
    const nextStocks: Record<string, string> = {};
    for (const p of products) {
      nextPrices[p.id] = String(Math.round(p.priceMinor / 100));
      nextStocks[p.id] = p.stockAvailable === null ? '' : String(p.stockAvailable);
    }
    setPriceDrafts(nextPrices);
    setStockDrafts(nextStocks);
  }, [products]);

  const handleUpdate = async (id: string, body: { priceMinor?: number; stockAvailable?: number | null; active?: boolean }) => {
    try {
      await api.updateAdminProduct(id, body);
      notify('Product updated.', 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Product update failed.', 'error');
    }
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Products & Inventory Control</h1>
        <div className="space-y-4">
          {products.map((prod) => (
            <div
              key={prod.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]"
            >
              <div>
                <p className="font-mono-data text-xs text-[#4F46E5] dark:text-[#818CF8]">{prod.sku}</p>
                <p className="text-base font-bold">{prod.name}</p>
                <p className="text-xs text-zinc-500">
                  Price: {formatInrFromMinor(prod.priceMinor)} · Stock:{' '}
                  {prod.stockAvailable === null ? 'Unconfigured (Made to order)' : prod.stockAvailable}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-xs">
                  <span className="text-zinc-500">₹</span>
                  <input
                    type="number"
                    min={1}
                    aria-label={`${prod.name} price INR`}
                    value={priceDrafts[prod.id] ?? ''}
                    onChange={(e) => setPriceDrafts((d) => ({ ...d, [prod.id]: e.target.value }))}
                    className="h-8 w-20 rounded-lg border border-black/15 bg-transparent px-2 text-xs tabular-nums dark:border-white/15"
                  />
                </label>
                <label className="flex items-center gap-1 text-xs">
                  <span className="text-zinc-500">Stock</span>
                  <input
                    type="number"
                    min={0}
                    placeholder="∞"
                    aria-label={`${prod.name} stock`}
                    value={stockDrafts[prod.id] ?? ''}
                    onChange={(e) => setStockDrafts((d) => ({ ...d, [prod.id]: e.target.value }))}
                    className="h-8 w-16 rounded-lg border border-black/15 bg-transparent px-2 text-xs tabular-nums dark:border-white/15"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const inr = Number(priceDrafts[prod.id]);
                    const stkRaw = stockDrafts[prod.id]?.trim();
                    handleUpdate(prod.id, {
                      priceMinor: Number.isFinite(inr) && inr > 0 ? Math.round(inr * 100) : prod.priceMinor,
                      stockAvailable: stkRaw === '' ? null : Math.max(0, Number(stkRaw) || 0),
                    });
                  }}
                  className="rounded-lg bg-[#4F46E5] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdate(prod.id, {
                      stockAvailable: prod.stockAvailable === null ? 50 : prod.stockAvailable + 25,
                    })
                  }
                  className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium dark:border-white/15"
                >
                  +25 Stock
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdate(prod.id, { active: !prod.active })}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    prod.active
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-zinc-500/15 text-zinc-400'
                  }`}
                >
                  {prod.active ? 'Active' : 'Inactive'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </PageTransition>
  );
}

function AdminCardsView({ cards, onReload }: { cards: DigitalCard[]; onReload: () => Promise<void> }) {
  const { notify } = useApp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DigitalCard['status']>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const filtered = cards.filter((card) => {
    if (statusFilter !== 'all' && card.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      card.title.toLowerCase().includes(q) ||
      card.slug.toLowerCase().includes(q) ||
      card.business.businessName.toLowerCase().includes(q) ||
      (card.ownerEmail || '').toLowerCase().includes(q) ||
      card.profile.fullName.toLowerCase().includes(q)
    );
  });

  const handleStatus = async (card: DigitalCard, status: DigitalCard['status']) => {
    try {
      await api.updateAdminCardStatus(card.id, status).catch(() => {});
      if (isCloudSyncActive()) {
        await updateCardStatusInCloud(card.id, status, card.version).catch(() => {});
      }
      notify(`Card status changed to ${status}.`, 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update card status.', 'error');
    }
  };

  const handleCopyLink = async (card: DigitalCard) => {
    const fullUrl = `${origin}/card/${card.slug}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedId(card.id);
      notify('Card link copied!', 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === card.id ? null : prev)), 2000);
    } catch {
      notify('Unable to copy link. You can select and copy the URL directly.', 'info');
    }
  };

  const badgeTone = (status: DigitalCard['status']) => {
    switch (status) {
      case 'published':
        return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
      case 'draft':
        return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30';
      case 'archived':
        return 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30';
      default:
        return 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 border-zinc-500/30';
    }
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">All Platform Digital Cards ({cards.length})</h1>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
              <Cloud className="h-3.5 w-3.5 text-emerald-500" />
              <span>Synced with persistent cloud backup — open or copy any card link directly.</span>
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              placeholder="Search by card name, slug, business, or owner email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-full rounded-xl border border-black/15 bg-white pl-9 pr-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'published', 'draft', 'unpublished', 'archived'] as const).map((st) => {
              const count = st === 'all' ? cards.length : cards.filter((c) => c.status === st).length;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                    statusFilter === st
                      ? 'bg-[#4F46E5] text-white'
                      : 'border border-black/10 bg-white text-zinc-600 dark:border-white/10 dark:bg-[#111524] dark:text-zinc-300'
                  }`}
                >
                  {st} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-black/10 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#111524]">
            No matching digital cards found.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((card) => {
              const relUrl = `/card/${card.slug}`;
              const fullUrl = `${origin}${relUrl}`;
              const isCopied = copiedId === card.id;
              return (
                <div
                  key={card.id}
                  className="rounded-2xl border border-black/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#111524]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-zinc-900 dark:text-white">{card.title}</p>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono-data text-[10px] font-semibold uppercase ${badgeTone(card.status)}`}
                        >
                          {card.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-500">
                        {card.profile.fullName}
                        {card.business.businessName ? ` · ${card.business.businessName}` : ''}
                        {card.ownerEmail ? ` · Owner: ${card.ownerEmail}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {card.status !== 'published' && (
                        <button
                          type="button"
                          onClick={() => handleStatus(card, 'published')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Publish
                        </button>
                      )}
                      {card.status === 'published' && (
                        <button
                          type="button"
                          onClick={() => handleStatus(card, 'unpublished')}
                          className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium hover:border-[#4F46E5] dark:border-white/15"
                        >
                          Unpublish
                        </button>
                      )}
                      {card.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => handleStatus(card, 'archived')}
                          className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-500 hover:bg-red-500/10"
                        >
                          Archive
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Clickable Live Card Link Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 bg-zinc-50 px-3 py-2 dark:border-white/10 dark:bg-[#090B12]">
                    <a
                      href={relUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-w-0 flex-1 items-center gap-2 font-mono-data text-xs text-[#4F46E5] dark:text-[#818CF8] hover:underline"
                    >
                      <Link2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{fullUrl}</span>
                    </a>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(card)}
                        className="inline-flex items-center gap-1 rounded-lg border border-black/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524] dark:text-zinc-200"
                      >
                        {isCopied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                        <span>{isCopied ? 'Copied' : 'Copy Link'}</span>
                      </button>
                      <a
                        href={relUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#4F46E5] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4338CA]"
                      >
                        <span>Open Live</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageTransition>
  );
}

function AdminCustomersView({
  customers,
  onReload,
}: {
  customers: AdminCustomerSummary[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'suspended' | 'google' | 'email' | 'with_cards' | 'paid'>('all');
  const [syncing, setSyncing] = useState(false);

  const handleSyncRefresh = async () => {
    setSyncing(true);
    try {
      await onReload();
      notify('Registered customers synced & refreshed.', 'success');
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleSuspend = async (cust: AdminCustomerSummary) => {
    const next = cust.status === 'suspended' ? 'active' : 'suspended';
    try {
      await api.updateCustomerStatus(cust.id, next);
      notify(`Customer ${cust.fullName} set to ${next}.`, 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const csvSafe = (val: unknown) => {
    const s = String(val ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  const handleExportCsv = () => {
    const headers = [
      'Full Name',
      'Email',
      'Phone',
      'Business Name',
      'Auth Method',
      'Plan',
      'Status',
      'Cards',
      'Published Cards',
      'Orders',
      'Upgrade Requests',
      'Joined At',
      'Last Login At',
    ];
    const rows = filtered.map((c) => [
      csvSafe(c.fullName),
      csvSafe(c.email),
      csvSafe(c.phone || ''),
      csvSafe(c.businessName || ''),
      csvSafe(c.authProvider || (c.googleUid ? 'google' : 'email')),
      csvSafe(c.planId || 'free'),
      csvSafe(c.status),
      csvSafe(c.cardCount ?? 0),
      csvSafe(c.publishedCardCount ?? 0),
      csvSafe(c.orderCount ?? 0),
      csvSafe(c.upgradeCount ?? 0),
      csvSafe(c.createdAt || ''),
      csvSafe(c.lastLoginAt || ''),
    ]);
    const csv = '\uFEFF' + [headers.map(csvSafe).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nesorx-registered-customers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${filtered.length} customers to CSV.`, 'success');
  };

  const q = search.trim().toLowerCase();
  const filtered = customers.filter((c) => {
    if (filter === 'active' && c.status !== 'active') return false;
    if (filter === 'suspended' && c.status !== 'suspended') return false;
    if (filter === 'google' && c.authProvider !== 'google' && c.authProvider !== 'both' && !c.googleUid) return false;
    if (filter === 'email' && c.authProvider === 'google' && !c.googleUid) return false;
    if (filter === 'with_cards' && (c.cardCount || 0) === 0) return false;
    if (filter === 'paid' && (!c.planId || c.planId === 'free')) return false;
    if (!q) return true;
    return [c.fullName, c.email, c.phone, c.businessName, c.id]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const googleCount = customers.filter((c) => c.authProvider === 'google' || c.authProvider === 'both' || Boolean(c.googleUid)).length;
  const withCardsCount = customers.filter((c) => (c.cardCount || 0) > 0).length;
  const paidCount = customers.filter((c) => c.planId && c.planId !== 'free').length;

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <PageTransition>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Registered Customers ({customers.length})</h1>
            <p className="text-xs text-zinc-500">
              Every customer who signs up or logs in via Email or Google appears here automatically and stays synced with cloud backup.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSyncRefresh}
              disabled={syncing}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3 text-xs font-semibold hover:border-[#4F46E5] disabled:opacity-60 dark:border-white/15 dark:bg-[#111524]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing…' : 'Sync & Refresh'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#4F46E5] px-3 text-xs font-semibold text-white hover:bg-[#e54500] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Total Registered</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{customers.length}</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Google Sign-In</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{googleCount}</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">With Cards</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{withCardsCount}</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Paid Plans</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{paidCount}</p>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-black/10 bg-white p-3 dark:border-white/10 dark:bg-[#111524]">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, business..."
              className="h-9 w-full rounded-xl border border-black/10 bg-transparent pl-9 pr-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'All'],
                ['active', 'Active'],
                ['suspended', 'Suspended'],
                ['google', 'Google'],
                ['with_cards', 'With Cards'],
                ['paid', 'Paid'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  filter === key
                    ? 'bg-[#4F46E5] text-white'
                    : 'bg-black/5 text-zinc-600 hover:bg-black/10 dark:bg-white/10 dark:text-zinc-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-black/10 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#111524]">
            {customers.length === 0
              ? 'No customer accounts registered yet. New email and Google sign-ins will appear here automatically.'
              : 'No customers match your current search or filter.'}
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((c) => {
              const authLabel =
                c.authProvider === 'both'
                  ? 'Google + Email'
                  : c.authProvider === 'google' || c.googleUid
                    ? 'Google'
                    : 'Email';
              const plan = (c.planId || 'free').toUpperCase();
              const isPaid = c.planId && c.planId !== 'free';
              return (
                <div
                  key={c.id}
                  className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      {c.avatarUrl && c.avatarUrl.startsWith('https://') ? (
                        <img
                          src={c.avatarUrl}
                          alt={c.fullName}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 shrink-0 rounded-xl object-cover border border-black/10 dark:border-white/10"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#4F46E5]/15 text-xs font-bold text-[#4F46E5] dark:text-[#818CF8]">
                          {(c.fullName || c.email || 'U').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-bold">{c.fullName}</p>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              isPaid
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-zinc-500/15 text-zinc-500'
                            }`}
                          >
                            {plan}
                          </span>
                          <span className="rounded bg-blue-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                            {authLabel}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              c.status === 'suspended'
                                ? 'bg-red-500/15 text-red-500'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                          <span className="inline-flex items-center gap-1 break-all">
                            <Mail className="h-3.5 w-3.5 shrink-0" />
                            {c.email}
                          </span>
                          {c.phone && (
                            <span className="inline-flex items-center gap-1 font-mono-data">
                              <Phone className="h-3.5 w-3.5 shrink-0" />
                              {c.phone}
                            </span>
                          )}
                          {c.businessName && (
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="h-3.5 w-3.5 shrink-0" />
                              {c.businessName}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-zinc-500">
                          <span>
                            Cards: <strong className="text-zinc-900 dark:text-zinc-100">{c.cardCount ?? 0}</strong> ({c.publishedCardCount ?? 0} live)
                          </span>
                          <span>
                            Orders: <strong className="text-zinc-900 dark:text-zinc-100">{c.orderCount ?? 0}</strong>
                          </span>
                          <span>
                            Upgrades: <strong className="text-zinc-900 dark:text-zinc-100">{c.upgradeCount ?? 0}</strong>
                          </span>
                          <span>Joined: {formatDate(c.createdAt)}</span>
                          <span>Last Login: {formatDate(c.lastLoginAt || c.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {c.phone && (
                        <a
                          href={`https://wa.me/${c.phone.replace(/[^\d]/g, '').length === 10 ? `91${c.phone.replace(/[^\d]/g, '')}` : c.phone.replace(/[^\d]/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-500/30 px-2.5 text-[11px] font-semibold text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleSuspend(c)}
                        className={`h-8 rounded-lg px-3 text-xs font-semibold ${
                          c.status === 'suspended'
                            ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                            : 'border border-red-500/30 text-red-500 hover:bg-red-500/10'
                        }`}
                      >
                        {c.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageTransition>
  );
}

function AdminSupportView({
  tickets,
  inquiries,
  onReload,
}: {
  tickets: SupportTicket[];
  inquiries: AdminInquiry[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});

  const handleReply = async (id: string) => {
    const msg = replyMap[id]?.trim();
    if (!msg) return;
    try {
      const res = await api.replyAdminSupport(id, msg, 'in_progress');
      if (isCloudSyncActive() && res.ticket) {
        await updateSupportTicketInCloud(res.ticket).catch(() => {});
      }
      setReplyMap((p) => ({ ...p, [id]: '' }));
      notify('Reply sent to customer.', 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reply failed.', 'error');
    }
  };

  return (
    <PageTransition>
      <div className="space-y-8">
        {/* Upgrade & Contact Inquiries */}
        <div className="space-y-4">
          <h1 className="text-2xl font-bold">Upgrade & Contact Inquiries ({inquiries.length})</h1>
          {inquiries.length === 0 ? (
            <div className="rounded-2xl border border-black/10 bg-white p-6 text-xs text-zinc-500 dark:border-white/10 dark:bg-[#141417]">
              No upgrade or contact inquiries yet.
            </div>
          ) : (
            <div className="space-y-3">
              {inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="rounded-2xl border border-black/10 bg-white p-5 space-y-2 dark:border-white/10 dark:bg-[#141417]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-zinc-900 dark:text-white">{inq.name}</p>
                    <span className="font-mono-data text-[11px] text-zinc-500">
                      {new Date(inq.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500">
                    {inq.email} {inq.phone ? `· ${inq.phone}` : ''}
                  </p>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                    {inq.message}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Support Tickets */}
        <div className="space-y-4">
          <h2 className="text-xl font-bold">Support Tickets ({tickets.length})</h2>
          {tickets.length === 0 ? (
            <div className="rounded-2xl border border-black/10 bg-white p-6 text-xs text-zinc-500 dark:border-white/10 dark:bg-[#141417]">
              No support tickets open.
            </div>
          ) : (
            <div className="space-y-4">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-black/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#141417]"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold">{t.subject}</p>
                    <span className="font-mono-data text-xs uppercase text-[#4F46E5] dark:text-[#818CF8]">{t.status}</span>
                  </div>
                  <p className="text-xs text-zinc-500">
                    From {t.customerName} · {t.category} · {t.priority}
                  </p>
                  <p className="text-xs">{t.description}</p>
                  <div className="flex gap-2 pt-2">
                    <input
                      type="text"
                      placeholder="Write admin reply…"
                      value={replyMap[t.id] || ''}
                      onChange={(e) => setReplyMap((p) => ({ ...p, [t.id]: e.target.value }))}
                      className="h-9 flex-1 rounded-lg border border-black/15 bg-transparent px-3 text-xs dark:border-white/15"
                    />
                    <button
                      type="button"
                      onClick={() => handleReply(t.id)}
                      className="rounded-lg bg-[#4F46E5] px-3.5 text-xs font-semibold text-white"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}

function AdminSettingsView({
  auditLogs,
  settings,
  health,
  onReload,
}: {
  auditLogs: AuditLogEntry[];
  settings: Record<string, unknown>;
  health: Awaited<ReturnType<typeof api.getHealth>> | null;
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();
  const [upiDisplayId, setUpiDisplayId] = useState(String(settings.upiDisplayId || ''));
  const [upiAccountName, setUpiAccountName] = useState(String(settings.upiAccountName || ''));
  const [maintenanceMode, setMaintenanceMode] = useState(Boolean(settings.maintenanceMode));

  useEffect(() => {
    setUpiDisplayId(String(settings.upiDisplayId || ''));
    setUpiAccountName(String(settings.upiAccountName || ''));
    setMaintenanceMode(Boolean(settings.maintenanceMode));
  }, [settings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.updateAdminSettings({ upiDisplayId, upiAccountName, maintenanceMode });
      notify('Platform settings saved.', 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    }
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Audit Logs, Settings & System Health</h1>

        {health && (
          <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#111524]">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
              <h2 className="text-base font-bold">Live System Health</h2>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 text-xs">
              {Object.entries(health.services).map(([svc, state]) => (
                <div key={svc} className="rounded-xl border border-black/10 p-3 dark:border-white/10">
                  <p className="font-mono-data text-[11px] text-zinc-500">{svc}</p>
                  <p
                    className={`mt-1 font-semibold ${
                      state === 'healthy'
                        ? 'text-emerald-500'
                        : state === 'manual_upi_only'
                          ? 'text-amber-500'
                          : 'text-zinc-400'
                    }`}
                  >
                    {state}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-black/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#111524]"
        >
          <h2 className="text-base font-bold">Manual UPI Billing Settings</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-upi-id" className="block text-xs font-medium">UPI Display ID</label>
              <input
                id="set-upi-id"
                type="text"
                placeholder="e.g. business@upi"
                value={upiDisplayId}
                onChange={(e) => setUpiDisplayId(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15"
              />
            </div>
            <div>
              <label htmlFor="set-upi-name" className="block text-xs font-medium">Account Holder Name</label>
              <input
                id="set-upi-name"
                type="text"
                value={upiAccountName}
                onChange={(e) => setUpiAccountName(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
              className="h-4 w-4 accent-[#4F46E5]"
            />
            <span>Enable Maintenance Banner Mode</span>
          </label>
          <button type="submit" className="rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white">
            Save Settings
          </button>
        </form>

        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#111524]">
          <h2 className="text-base font-bold">Security Audit Trail ({auditLogs.length})</h2>
          <div className="mt-3 max-h-80 overflow-y-auto divide-y divide-black/10 text-xs dark:divide-white/10">
            {auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-mono-data font-semibold">{log.action}</span>
                <span className="text-zinc-500">
                  {log.actorRole} · {log.outcome} · {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
