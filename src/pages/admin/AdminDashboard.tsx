import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  CreditCard,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  LayoutDashboard,
  Link2,
  LogOut,
  Package,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  isCloudSyncActive,
  loadAllCardsFromCloudForAdmin,
  mergeCardsByNewest,
  updateCardStatusInCloud,
} from '../../services/firestoreSync';
import { useApp } from '../../contexts/AppContext';
import type {
  AuditLogEntry,
  DigitalCard,
  OrderRecord,
  OrderStatus,
  PaymentRecord,
  ProductItem,
  SupportTicket,
  UserAccount,
} from '../../types';
import { formatInrFromMinor } from '../../utils/cardLogic';
import { AssistantWidget, type AssistantMessage } from '../../components/ui/AssistantWidget';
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
  { to: '/admin/assistant', label: 'AI Assistant', icon: Sparkles },
  { to: '/admin/payments', label: 'UPI Verification Queue', icon: FileCheck2 },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/admin/products', label: 'Products & Inventory', icon: Package },
  { to: '/admin/cards', label: 'Digital Cards', icon: CreditCard },
  { to: '/admin/customers', label: 'Customers', icon: Users },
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
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [cards, setCards] = useState<DigitalCard[]>([]);
  const [customers, setCustomers] = useState<UserAccount[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [inquiries, setInquiries] = useState<AdminInquiry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [health, setHealth] = useState<Awaited<ReturnType<typeof api.getHealth>> | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAdminData = useCallback(async () => {
    try {
      const [ov, pay, ord, prod, crd, cust, tkt, inq, aud, setRes, hlth] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminPayments(),
        api.getAdminOrders(),
        api.getAdminProducts(),
        api.getAdminCards(),
        api.getAdminCustomers(),
        api.getAdminSupport(),
        api.getAdminInquiries().catch(() => ({ inquiries: [] })),
        api.getAdminAuditLogs(),
        api.getAdminSettings(),
        api.getHealth(),
      ]);
      setOverview(ov);
      setPayments(pay.payments);
      setOrders(ord.orders);
      setProducts(prod.products);
      let mergedCards = crd.cards;
      if (isCloudSyncActive()) {
        const cloudCards = await loadAllCardsFromCloudForAdmin().catch(() => []);
        if (cloudCards.length > 0) {
          const serverIds = new Set(crd.cards.map((c) => c.id));
          const missingOnServer = cloudCards.filter((cc) => !serverIds.has(cc.id));
          if (missingOnServer.length > 0) {
            await api.syncCards(missingOnServer).catch(() => {});
          }
          mergedCards = mergeCardsByNewest(crd.cards, cloudCards);
        }
      }
      setCards(mergedCards);
      setCustomers(cust.customers);
      setTickets(tkt.tickets);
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

  const pendingReviews = payments.filter((p) => p.status === 'under_review').length;

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Mobile Admin Navigation (< lg) */}
      <div className="mb-6 space-y-3 lg:hidden">
        <div className="flex items-center justify-between rounded-2xl border border-black/10 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#151518]">
          <div>
            <span className="font-mono-data text-[11px] font-semibold uppercase text-[#FF4D00]">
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
                    ? 'bg-[#FF4D00] text-white'
                    : 'border border-black/10 bg-white text-zinc-700 dark:border-white/10 dark:bg-[#151518] dark:text-zinc-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block lg:col-span-3">
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#151518]">
            <div className="border-b border-black/10 pb-4 dark:border-white/10">
              <div className="flex items-center gap-2 text-[#FF4D00]">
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
                        ? 'bg-[#FF4D00] text-white'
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
            <div className="flex min-h-[40vh] items-center justify-center rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#151518]">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#FF4D00] border-t-transparent" />
            </div>
          ) : (
            <Routes>
              <Route index element={<AdminOverviewView overview={overview} inquiriesCount={inquiries.length} />} />
              <Route path="assistant" element={<AdminAssistantView />} />
              <Route
                path="payments"
                element={<AdminPaymentsView payments={payments} onReload={loadAdminData} />}
              />
              <Route
                path="orders"
                element={<AdminOrdersView orders={orders} onReload={loadAdminData} />}
              />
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
    </div>
  );
}

function AdminOverviewView({
  overview,
  inquiriesCount,
}: {
  overview: Awaited<ReturnType<typeof api.getAdminOverview>>;
  inquiriesCount: number;
}) {
  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Platform Operations Overview</h1>
            <p className="text-xs text-zinc-500">
              Live revenue, cards, customers, and {inquiriesCount} upgrade/contact inquiries.
            </p>
          </div>
          <Link
            to="/admin/assistant"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FF4D00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E04400]"
          >
            <Sparkles className="h-4 w-4" /> Open Admin AI Copilot
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]">
            <p className="text-xs text-zinc-500">Verified Net Revenue</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-emerald-500">
              {formatInrFromMinor(overview.financials.netRecordedRevenueMinor)}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Refunded: {formatInrFromMinor(overview.financials.refundedMinor)}
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]">
            <p className="text-xs text-zinc-500">Pending UPI Review</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-amber-500">
              {formatInrFromMinor(overview.financials.pendingPaymentValueMinor)}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {overview.financials.pendingReviewCount} awaiting verification
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]">
            <p className="text-xs text-zinc-500">Published Cards</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{overview.cards.published}</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {overview.cards.total} total ({overview.cards.draft} drafts)
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]">
            <p className="text-xs text-zinc-500">Customers & Orders</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{overview.customers.total}</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {overview.orders.pending} pending orders / {overview.orders.total} total
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#151518]">
          <h2 className="text-base font-bold">Recent Audit Logs</h2>
          <div className="mt-4 divide-y divide-black/10 text-xs dark:divide-white/10">
            {overview.recentAuditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-mono-data font-semibold text-[#FF4D00]">{log.action}</span>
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
      notify('Payment verified and customer entitlement activated.', 'success');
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
                    ? 'bg-[#FF4D00] text-white'
                    : 'border border-black/10 bg-white text-zinc-600 dark:border-white/10 dark:bg-[#151518] dark:text-zinc-300'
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
              className="h-10 w-full rounded-xl border border-red-500/30 bg-white px-3 text-sm dark:bg-[#0C0C0D]"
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
            <div className="rounded-2xl border border-black/10 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#151518]">
              No matching manual UPI submissions found.
            </div>
          ) : (
            filteredPayments.map((pay) => (
              <div
                key={pay.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]"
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
      await api.updateAdminOrderStatus(id, status);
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
          <div className="rounded-2xl border border-black/10 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#151518]">
            No hardware orders placed yet.
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((ord) => {
              const allowedNext = ORDER_NEXT_STATES[ord.status] || [];
              return (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]"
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
                        className="rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium capitalize hover:border-[#FF4D00] dark:border-white/15"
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
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]"
            >
              <div>
                <p className="font-mono-data text-xs text-[#FF4D00]">{prod.sku}</p>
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
                  className="rounded-lg bg-[#FF4D00] px-3 py-1.5 text-xs font-semibold text-white"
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
              className="h-10 w-full rounded-xl border border-black/15 bg-white pl-9 pr-3 text-xs outline-none focus:border-[#FF4D00] dark:border-white/15 dark:bg-[#151518]"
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
                      ? 'bg-[#FF4D00] text-white'
                      : 'border border-black/10 bg-white text-zinc-600 dark:border-white/10 dark:bg-[#151518] dark:text-zinc-300'
                  }`}
                >
                  {st} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-black/10 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#151518]">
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
                  className="rounded-2xl border border-black/10 bg-white p-5 space-y-3 dark:border-white/10 dark:bg-[#151518]"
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
                          className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium hover:border-[#FF4D00] dark:border-white/15"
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
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 bg-zinc-50 px-3 py-2 dark:border-white/10 dark:bg-[#0C0C0D]">
                    <a
                      href={relUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-w-0 flex-1 items-center gap-2 font-mono-data text-xs text-[#FF4D00] hover:underline"
                    >
                      <Link2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{fullUrl}</span>
                    </a>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(card)}
                        className="inline-flex items-center gap-1 rounded-lg border border-black/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:border-[#FF4D00] dark:border-white/15 dark:bg-[#151518] dark:text-zinc-200"
                      >
                        {isCopied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                        <span>{isCopied ? 'Copied' : 'Copy Link'}</span>
                      </button>
                      <a
                        href={relUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FF4D00] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#E04400]"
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
  customers: UserAccount[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();

  const handleToggleSuspend = async (cust: UserAccount) => {
    const next = cust.status === 'suspended' ? 'active' : 'suspended';
    try {
      await api.updateCustomerStatus(cust.id, next);
      notify(`Customer ${cust.fullName} set to ${next}.`, 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Registered Customers ({customers.length})</h1>
        {customers.length === 0 ? (
          <div className="rounded-2xl border border-black/10 bg-white p-8 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-[#151518]">
            No customer accounts registered yet.
          </div>
        ) : (
          <div className="space-y-3">
            {customers.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]"
              >
                <div>
                  <p className="text-sm font-bold">{c.fullName}</p>
                  <p className="text-xs text-zinc-500">
                    {c.email} {c.phone ? `· ${c.phone}` : ''} · Status: {c.status}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleSuspend(c)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    c.status === 'suspended'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-red-500/30 text-red-500'
                  }`}
                >
                  {c.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </PageTransition>
  );
}

function AdminAssistantView() {
  const handleAsk = async (message: string, history: AssistantMessage[]) => {
    const res = await api.askAdminAssistant(
      message,
      history.map((m) => ({ role: m.role, text: m.content })),
    );
    return res.reply;
  };

  return (
    <PageTransition>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Admin AI Copilot</h1>
          <p className="text-sm text-zinc-500">
            Full platform overview across users, cards, QR scans, orders, revenue, stock, tickets, and upgrade inquiries.
          </p>
        </div>

        <AssistantWidget
          title="NESORX Admin Copilot"
          subtitle="Full live platform snapshot"
          placeholder="Ask anything about platform metrics, inquiries, or operations..."
          welcomeMessage="Hi! I have the full live snapshot of users, cards, QR scans, orders, revenue, stock, tickets, and upgrade inquiries. What should we check?"
          quickPrompts={[
            'Give full platform summary',
            'Show top cards by QR scans',
            'List recent Pro upgrade requests',
            'Draft follow-up WhatsApp for latest inquiry',
          ]}
          onSendMessage={handleAsk}
          maxHeightClass="max-h-[480px]"
        />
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
      await api.replyAdminSupport(id, msg, 'in_progress');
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
                    <span className="font-mono-data text-xs uppercase text-[#FF4D00]">{t.status}</span>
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
                      className="rounded-lg bg-[#FF4D00] px-3.5 text-xs font-semibold text-white"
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
          <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#151518]">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#FF4D00]" />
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
          className="rounded-2xl border border-black/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#151518]"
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
              className="h-4 w-4 accent-[#FF4D00]"
            />
            <span>Enable Maintenance Banner Mode</span>
          </label>
          <button type="submit" className="rounded-xl bg-[#FF4D00] px-4 py-2 text-xs font-semibold text-white">
            Save Settings
          </button>
        </form>

        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#151518]">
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
