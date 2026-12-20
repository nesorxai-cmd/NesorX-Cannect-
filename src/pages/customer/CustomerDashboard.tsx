import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  Check,
  Cloud,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageCircle,
  MessageSquareText,
  Package,
  Pencil,
  Phone,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  Share2,
  Shield,
  Sparkles,
  Trash2,
  User as UserIcon,
  Wifi,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  deleteCardFromCloud,
  deleteMessageInCloud,
  isCloudSyncActive,
  loadMyMessagesFromCloud,
  markMessageReadInCloud,
  reconcileUserCards,
  saveCardToCloud,
  saveOrderToCloud,
  saveSupportTicketToCloud,
  updateCardStatusInCloud,
} from '../../services/firestoreSync';
import { useApp } from '../../contexts/AppContext';
import { SUBSCRIPTION_PLANS, BRAND_CONTACT } from '../../constants/plans';
import type {
  BillingCycle,
  CardAnalytics,
  CardMessage,
  DigitalCard,
  NotificationItem,
  OrderRecord,
  PaymentRecord,
  PlanId,
  ProductItem,
  SubscriptionRecord,
  SupportTicket,
} from '../../types';
import {
  calculatePlanPrice,
  formatInrFromMinor,
  generateVCardString,
} from '../../utils/cardLogic';
import { computeEngagementPercent, createEmptyAnalytics } from '../../utils/analyticsLogic';
import { QRModal } from '../../components/cards/QRModal';
import { NfcSetupModal } from '../../components/cards/NfcSetupModal';
import { ShareModal } from '../../components/cards/ShareModal';
import { AssistantWidget, type AssistantMessage } from '../../components/ui/AssistantWidget';
import { ContactUpgradeCard } from '../../components/ui/ContactUpgradeCard';
import { CardStudioPage } from './CardStudioPage';
import { PageTransition } from '../../components/animations/PageTransition';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, exact: true },
  { to: '/dashboard/cards', label: 'My Cards', icon: CreditCard },
  { to: '/dashboard/messages', label: 'Messages', icon: MessageSquareText },
  { to: '/dashboard/assistant', label: 'AI Assistant', icon: Sparkles },
  { to: '/dashboard/orders', label: 'Hardware Orders', icon: Package },
  { to: '/dashboard/subscription', label: 'Plans & Upgrade', icon: Receipt },
  { to: '/dashboard/payments', label: 'Payments & Invoices', icon: FileText },
  { to: '/dashboard/support', label: 'Notifications & Support', icon: HelpCircle },
  { to: '/dashboard/profile', label: 'Profile & Security', icon: UserIcon },
];

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    published: 'bg-emerald-500/15 text-emerald-500',
    active: 'bg-emerald-500/15 text-emerald-500',
    verified: 'bg-emerald-500/15 text-emerald-500',
    delivered: 'bg-emerald-500/15 text-emerald-500',
    under_review: 'bg-amber-500/15 text-amber-500',
    pending: 'bg-amber-500/15 text-amber-500',
    draft: 'bg-zinc-500/15 text-zinc-400',
    unpublished: 'bg-zinc-500/15 text-zinc-400',
    rejected: 'bg-red-500/15 text-red-500',
    cancelled: 'bg-red-500/15 text-red-500',
  };
  return (
    <span className={`font-mono-data inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${map[status] || 'bg-black/5 text-zinc-500 dark:bg-white/10'}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function CustomerDashboard() {
  const { user, logout, setUser, notify, theme, toggleTheme, uiLang, setUiLang } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const [cards, setCards] = useState<DigitalCard[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [cardMessages, setCardMessages] = useState<CardMessage[]>([]);
  const [analyticsTotals, setAnalyticsTotals] = useState<CardAnalytics>(() => createEmptyAnalytics());
  const [perCardAnalytics, setPerCardAnalytics] = useState<
    Array<{
      cardId: string;
      title: string;
      slug: string;
      status: DigitalCard['status'];
      analytics: CardAnalytics;
    }>
  >([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [cRes, oRes, pRes, sRes, payRes, nRes, tRes, aRes, mRes] = await Promise.all([
        api.getMyCards(),
        api.getMyOrders(),
        api.getProducts(),
        api.getMySubscription(),
        api.getMyPayments(),
        api.getNotifications(),
        api.getSupportTickets(),
        api.getMyAnalytics().catch(() => ({ totals: createEmptyAnalytics(), perCard: [] })),
        api.getMyMessages().catch(() => ({ messages: [] })),
      ]);
      const reconciledCards = isCloudSyncActive()
        ? await reconcileUserCards(cRes.cards)
        : cRes.cards;
      let mergedMessages = mRes.messages;
      if (isCloudSyncActive() && reconciledCards.length > 0) {
        const cloudMsgs = await loadMyMessagesFromCloud(reconciledCards).catch(() => []);
        if (cloudMsgs.length > 0) {
          const msgById = new Map(mRes.messages.map((m) => [m.id, m]));
          for (const cm of cloudMsgs) {
            if (!msgById.has(cm.id)) msgById.set(cm.id, cm);
          }
          mergedMessages = Array.from(msgById.values()).sort(
            (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0),
          );
        }
      }
      setCards(reconciledCards);
      setOrders(oRes.orders);
      setProducts(pRes.products);
      setSubscription(sRes.current);
      setPayments(payRes.payments);
      setNotifications(nRes.notifications);
      setTickets(tRes.tickets);
      setAnalyticsTotals(aRes.totals);
      setPerCardAnalytics(aRes.perCard);
      setCardMessages(mergedMessages);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load dashboard workspace.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Mobile Quick Navigation (< lg) */}
      <div className="mb-6 space-y-3 lg:hidden">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#151518]">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">{user?.fullName}</p>
            <p className="font-mono-data text-[11px] font-semibold uppercase text-[#FF4D00]">
              Plan: {subscription?.planId || 'free'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-black/10 px-2.5 py-1.5 text-xs dark:border-white/15"
            >
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
            <button
              type="button"
              onClick={() => setUiLang(uiLang === 'en' ? 'hi' : 'en')}
              className="rounded-lg border border-black/10 px-2.5 py-1.5 text-xs font-semibold dark:border-white/15"
            >
              {uiLang === 'en' ? 'हिं' : 'EN'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign Out"
              className="rounded-lg border border-red-500/20 p-1.5 text-red-500"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
        <nav
          aria-label="Mobile customer dashboard navigation"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {NAV_ITEMS.map((item) => {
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
        {/* Desktop Sidebar Navigation */}
        <aside className="hidden lg:block lg:col-span-3">
          <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#151518]">
            <div className="border-b border-black/10 pb-4 dark:border-white/10">
              <p className="text-sm font-bold text-zinc-900 dark:text-white">{user?.fullName}</p>
              <p className="truncate text-xs text-zinc-500">{user?.email}</p>
              <p className="mt-2 font-mono-data text-[11px] font-semibold uppercase text-[#FF4D00]">
                Plan: {subscription?.planId || 'free'}
              </p>
            </div>

            <nav aria-label="Customer dashboard navigation" className="mt-4 flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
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
                    {item.to === '/dashboard/support' && unreadCount > 0 && (
                      <span className="rounded-full bg-white/20 px-1.5 py-0.5 font-mono-data text-[10px]">
                        {unreadCount}
                      </span>
                    )}
                    {item.to === '/dashboard/messages' && cardMessages.filter((m) => !m.read).length > 0 && (
                      <span className="rounded-full bg-[#FF4D00]/20 px-1.5 py-0.5 font-mono-data text-[10px] font-bold">
                        {cardMessages.filter((m) => !m.read).length}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-4 border-t border-black/10 pt-4 space-y-2 dark:border-white/10">
              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex-1 rounded-lg border border-black/10 px-2.5 py-1.5 text-center dark:border-white/15"
                >
                  {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
                </button>
                <button
                  type="button"
                  onClick={() => setUiLang(uiLang === 'en' ? 'hi' : 'en')}
                  className="rounded-lg border border-black/10 px-2.5 py-1.5 font-semibold dark:border-white/15"
                >
                  {uiLang === 'en' ? 'हिं' : 'EN'}
                </button>
              </div>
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

        {/* Main Panel */}
        <div className="lg:col-span-9">
          {loading ? (
            <div className="flex min-h-[40vh] items-center justify-center rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#151518]">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#FF4D00] border-t-transparent" />
            </div>
          ) : (
            <Routes>
              <Route
                index
                element={
                  <OverviewView
                    cards={cards}
                    orders={orders}
                    subscription={subscription}
                    totals={analyticsTotals}
                    perCard={perCardAnalytics}
                    messages={cardMessages}
                  />
                }
              />
              <Route path="cards" element={<MyCardsView cards={cards} onReload={loadAll} />} />
              <Route path="cards/new" element={<CardStudioPage />} />
              <Route path="cards/:id/edit" element={<CardStudioPage />} />
              <Route
                path="messages"
                element={<MessagesView messages={cardMessages} onReload={loadAll} />}
              />
              <Route path="assistant" element={<CustomerAssistantView />} />
              <Route
                path="orders"
                element={<OrdersView products={products} orders={orders} onReload={loadAll} />}
              />
              <Route
                path="subscription"
                element={<SubscriptionView subscription={subscription} />}
              />
              <Route path="payments" element={<PaymentsView payments={payments} />} />
              <Route
                path="support"
                element={
                  <SupportView
                    notifications={notifications}
                    tickets={tickets}
                    onReload={loadAll}
                  />
                }
              />
              <Route
                path="profile"
                element={<ProfileSecurityView onUserUpdated={setUser} />}
              />
            </Routes>
          )}
        </div>
      </div>
    </div>
  );
}

function OverviewView({
  cards,
  orders,
  subscription,
  totals,
  perCard,
  messages,
}: {
  cards: DigitalCard[];
  orders: OrderRecord[];
  subscription: SubscriptionRecord | null;
  totals: CardAnalytics;
  perCard: Array<{
    cardId: string;
    title: string;
    slug: string;
    status: DigitalCard['status'];
    analytics: CardAnalytics;
  }>;
  messages: CardMessage[];
}) {
  const publishedCount = cards.filter((c) => c.status === 'published').length;
  const unreadMessages = messages.filter((m) => !m.read).length;
  const metricTiles = [
    { label: 'Total Views', value: totals.views },
    { label: 'QR Scans', value: totals.qrScans },
    { label: 'Contacts Saved', value: totals.contactSaves },
    { label: 'Shares', value: totals.shares },
    { label: 'Messages', value: totals.messagesSent || messages.length },
    { label: 'WhatsApp Clicks', value: totals.whatsappClicks },
    { label: 'Calls', value: totals.callClicks },
    { label: 'Emails', value: totals.emailClicks },
    { label: 'Website Clicks', value: totals.websiteClicks },
    { label: 'AI Chats', value: totals.aiQuestions },
  ];

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Workspace Overview</h1>
            <p className="text-sm text-zinc-500">
              Live scan, contact save, share, and engagement analytics for your digital cards.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/dashboard/assistant"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-900 hover:border-[#FF4D00] dark:border-white/15 dark:bg-[#151518] dark:text-white"
            >
              <Sparkles className="h-4 w-4 text-[#FF4D00]" /> AI Assistant
            </Link>
            <Link
              to="/dashboard/cards/new"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FF4D00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E04400]"
            >
              <Plus className="h-4 w-4" /> Create Card
            </Link>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#141417]">
            <p className="text-xs text-zinc-500">Digital Cards</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{cards.length}</p>
            <p className="mt-1 text-xs text-emerald-500">{publishedCount} published live</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#141417]">
            <p className="text-xs text-zinc-500">QR Scans</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#FF4D00]">{totals.qrScans}</p>
            <p className="mt-1 text-xs text-zinc-500">{totals.views} total page views</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#141417]">
            <p className="text-xs text-zinc-500">Contacts Saved</p>
            <p className="mt-2 text-3xl font-bold tabular-nums">{totals.contactSaves}</p>
            <p className="mt-1 text-xs text-zinc-500">{totals.shares} shares sent</p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#141417]">
            <p className="text-xs text-zinc-500">Active Plan</p>
            <p className="mt-2 text-2xl font-bold uppercase text-zinc-900 dark:text-white">
              {subscription?.planId || 'free'}
            </p>
            <Link to="/dashboard/subscription" className="mt-1 inline-block text-xs font-medium text-[#FF4D00] hover:underline">
              {orders.length} hardware orders · Upgrade
            </Link>
          </div>
        </div>

        {/* Full Live Card Analytics Breakdown */}
        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#141417]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">Live Card Analytics</h2>
              <p className="text-xs text-zinc-500">Every QR scan, saved contact, share, and click recorded in real time.</p>
            </div>
            <span className="text-xs font-medium text-zinc-500 tabular-nums">
              {totals.aiQuestions} AI questions answered
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {metricTiles.map((tile) => (
              <div
                key={tile.label}
                className="rounded-xl border border-black/10 bg-zinc-50 p-3.5 dark:border-white/10 dark:bg-white/[0.03]"
              >
                <p className="text-[11px] text-zinc-500">{tile.label}</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-zinc-900 dark:text-white">
                  {tile.value}
                </p>
              </div>
            ))}
          </div>

          {perCard.length > 0 && (
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-black/10 text-zinc-500 dark:border-white/10">
                    <th className="pb-3 font-medium">Card</th>
                    <th className="pb-3 text-right font-medium">Views</th>
                    <th className="pb-3 text-right font-medium">QR Scans</th>
                    <th className="pb-3 text-right font-medium">Saved</th>
                    <th className="pb-3 text-right font-medium">Shared</th>
                    <th className="pb-3 text-right font-medium">WhatsApp</th>
                    <th className="pb-3 text-right font-medium">Calls</th>
                    <th className="pb-3 text-right font-medium">AI Chats</th>
                    <th className="pb-3 pl-4 font-medium">Engagement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {perCard.map((row) => {
                    const actions =
                      row.analytics.contactSaves +
                      row.analytics.shares +
                      row.analytics.whatsappClicks +
                      row.analytics.callClicks +
                      row.analytics.emailClicks +
                      row.analytics.websiteClicks +
                      row.analytics.socialClicks +
                      row.analytics.aiQuestions;
                    const pct = computeEngagementPercent(actions, row.analytics.views);
                    return (
                      <tr key={row.cardId} className="hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
                        <td className="py-3 pr-3">
                          <Link
                            to={`/dashboard/cards/${row.cardId}/edit`}
                            className="font-semibold text-zinc-900 hover:text-[#FF4D00] dark:text-white"
                          >
                            {row.title}
                          </Link>
                          <p className="font-mono-data text-[11px] text-zinc-500">/card/{row.slug}</p>
                        </td>
                        <td className="py-3 text-right tabular-nums">{row.analytics.views}</td>
                        <td className="py-3 text-right tabular-nums font-semibold text-[#FF4D00]">
                          {row.analytics.qrScans}
                        </td>
                        <td className="py-3 text-right tabular-nums font-semibold">{row.analytics.contactSaves}</td>
                        <td className="py-3 text-right tabular-nums">{row.analytics.shares}</td>
                        <td className="py-3 text-right tabular-nums">{row.analytics.whatsappClicks}</td>
                        <td className="py-3 text-right tabular-nums">{row.analytics.callClicks}</td>
                        <td className="py-3 text-right tabular-nums">{row.analytics.aiQuestions}</td>
                        <td className="py-3 pl-4">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                              <div
                                className="h-full bg-[#FF4D00]"
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <span className="tabular-nums text-zinc-500">{pct}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Cards List */}
        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#141417]">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Your Digital Business Cards</h2>
            <Link to="/dashboard/cards" className="text-xs font-semibold text-[#FF4D00] hover:underline">
              Manage Cards, QR & NFC →
            </Link>
          </div>

          {cards.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-black/15 p-8 text-center dark:border-white/15">
              <p className="text-sm font-semibold">No digital cards created yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Launch Card Studio to build your first bilingual NFC & QR business identity.
              </p>
              <Link
                to="/dashboard/cards/new"
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#FF4D00] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Build First Card
              </Link>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-black/10 dark:divide-white/10">
              {cards.slice(0, 4).map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{c.title}</span>
                      <StatusBadge status={c.status} />
                    </div>
                    <p className="font-mono-data text-xs text-zinc-500">/card/{c.slug}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/dashboard/cards/${c.id}/edit`}
                      className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium dark:border-white/15"
                    >
                      Edit
                    </Link>
                    {c.status === 'published' && (
                      <Link
                        to={`/card/${c.slug}`}
                        target="_blank"
                        className="rounded-lg bg-[#FF4D00]/10 px-3 py-1.5 text-xs font-semibold text-[#FF4D00]"
                      >
                        Open Live
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {/* Recent Incoming Card Messages Preview */}
        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#141417]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                Recent Card Messages {unreadMessages > 0 && <span className="ml-1.5 text-xs font-semibold text-[#FF4D00]">({unreadMessages} unread)</span>}
              </h2>
              <p className="text-xs text-zinc-500">Inquiries sent directly by visitors from your digital cards.</p>
            </div>
            <Link to="/dashboard/messages" className="text-xs font-semibold text-[#FF4D00] hover:underline whitespace-nowrap">
              View Inbox →
            </Link>
          </div>
          {messages.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-500">
              No messages received yet. Anyone visiting your live card can tap “Send a Message” to reach you here.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-black/10 dark:divide-white/10">
              {messages.slice(0, 3).map((m) => (
                <div key={m.id} className="py-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                      {!m.read && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#FF4D00]" />}
                      {m.senderName} <span className="text-xs font-normal text-zinc-500">· {m.senderPhone}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2">{m.message}</p>
                  </div>
                  <span className="font-mono-data text-[11px] text-zinc-500 shrink-0">/card/{m.cardSlug}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}

function MessagesView({
  messages,
  onReload,
}: {
  messages: CardMessage[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const visible = filter === 'unread' ? messages.filter((m) => !m.read) : messages;
  const unreadCount = messages.filter((m) => !m.read).length;

  const handleMarkRead = async (msg: CardMessage) => {
    try {
      await api.markCardMessageRead(msg.id).catch(() => {});
      if (isCloudSyncActive()) {
        await markMessageReadInCloud(msg.cardId, msg.id).catch(() => {});
      }
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to mark message read.', 'error');
    }
  };

  const handleDelete = async (msg: CardMessage) => {
    try {
      await api.deleteCardMessage(msg.id).catch(() => {});
      if (isCloudSyncActive()) {
        await deleteMessageInCloud(msg.cardId, msg.id).catch(() => {});
      }
      notify('Message deleted.', 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete message.', 'error');
    }
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Card Messages</h1>
            <p className="text-sm text-zinc-500">
              All inquiries sent by visitors from your digital business cards.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-black/10 bg-white p-1 dark:border-white/10 dark:bg-[#141417]">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                filter === 'all' ? 'bg-[#FF4D00] text-white' : 'text-zinc-500'
              }`}
            >
              All ({messages.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                filter === 'unread' ? 'bg-[#FF4D00] text-white' : 'text-zinc-500'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/15 bg-white p-10 text-center dark:border-white/15 dark:bg-[#141417]">
            <MessageSquareText className="mx-auto h-7 w-7 text-zinc-400" />
            <p className="mt-3 text-sm font-semibold text-zinc-900 dark:text-white">
              {filter === 'unread' ? 'No unread messages' : 'No messages yet'}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Share your digital card link — when someone sends a message from your card, it appears here immediately.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map((m) => {
              const digits = m.senderPhone.replace(/[^\d]/g, '');
              const waHref = digits
                ? `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(`Hi ${m.senderName}, thanks for messaging ${m.cardTitle}!`)}`
                : '';
              return (
                <div
                  key={m.id}
                  className={`rounded-2xl border bg-white p-5 space-y-3 dark:bg-[#141417] ${
                    m.read ? 'border-black/10 dark:border-white/10' : 'border-[#FF4D00]/50'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {!m.read && (
                          <span className="inline-block h-2 w-2 rounded-full bg-[#FF4D00]" />
                        )}
                        <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                          {m.senderName}
                        </h2>
                        <span className="font-mono-data text-[11px] text-zinc-500">
                          /card/{m.cardSlug}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        {new Date(m.createdAt).toLocaleString()} · {m.cardTitle}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!m.read && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(m)}
                          className="inline-flex items-center gap-1 rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium hover:border-emerald-500 hover:text-emerald-500 dark:border-white/15"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Mark Read</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(m)}
                        aria-label={`Delete message from ${m.senderName}`}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-words">
                    {m.message}
                  </p>

                  <div className="flex flex-wrap gap-2 border-t border-black/10 pt-3 dark:border-white/10">
                    <a
                      href={`tel:${m.senderPhone.replace(/[^\d+]/g, '')}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-black/15 px-3 text-xs font-medium hover:border-[#FF4D00] dark:border-white/15"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#FF4D00]" />
                      <span className="tabular-nums">{m.senderPhone}</span>
                    </a>
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 text-xs font-semibold text-emerald-600 hover:border-emerald-500 dark:text-emerald-400"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Reply on WhatsApp</span>
                      </a>
                    )}
                    {m.senderEmail && (
                      <a
                        href={`mailto:${m.senderEmail}?subject=${encodeURIComponent(`Re: Your message on ${m.cardTitle}`)}`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-black/15 px-3 text-xs font-medium hover:border-zinc-400 dark:border-white/15"
                      >
                        <Mail className="h-3.5 w-3.5 text-zinc-500" />
                        <span className="truncate max-w-[200px]">{m.senderEmail}</span>
                      </a>
                    )}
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

function CustomerAssistantView() {
  const handleAsk = async (message: string, history: AssistantMessage[]) => {
    const res = await api.askCustomerAssistant(
      message,
      history.map((m) => ({ role: m.role, text: m.content })),
    );
    return res.reply;
  };

  return (
    <PageTransition>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Your AI Assistant</h1>
          <p className="text-sm text-zinc-500">
            Ask who messaged you on your cards, check QR scans &amp; saves, orders, or get bio ideas.
          </p>
        </div>

        <AssistantWidget
          title="NESORX Customer Assistant"
          subtitle="Scoped strictly to your account, cards & messages"
          placeholder="Ask who messaged you, your card scans, or orders..."
          welcomeMessage="Hi! I can tell you who sent messages on your cards, analyze your QR scans, saves, and shares, write bio copy in English or Hindi, and check your orders or plan."
          quickPrompts={[
            'Who sent me messages on my cards?',
            'Analyze my card scans & saves',
            'Write a Hindi bio for my card',
            'Check my orders & plan',
          ]}
          onSendMessage={handleAsk}
          maxHeightClass="max-h-[460px]"
        />
      </div>
    </PageTransition>
  );
}

function MyCardsView({ cards, onReload }: { cards: DigitalCard[]; onReload: () => Promise<void> }) {
  const { notify } = useApp();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [qrCard, setQrCard] = useState<DigitalCard | null>(null);
  const [nfcCard, setNfcCard] = useState<DigitalCard | null>(null);
  const [shareCard, setShareCard] = useState<DigitalCard | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = cards.filter(
    (c) =>
      c.title.toLowerCase().includes(search.toLowerCase()) ||
      c.slug.toLowerCase().includes(search.toLowerCase()) ||
      c.business.businessName.toLowerCase().includes(search.toLowerCase()),
  );

  const handleTogglePublish = async (card: DigitalCard) => {
    const nextStatus = card.status === 'published' ? 'unpublished' : 'published';
    try {
      const res = await api.updateCardStatus(card.id, nextStatus);
      if (isCloudSyncActive()) {
        await saveCardToCloud(res.card).catch(() =>
          updateCardStatusInCloud(card.id, nextStatus, res.card.version).catch(() => {}),
        );
      }
      notify(nextStatus === 'published' ? 'Card published live!' : 'Card unpublished.', 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleDuplicate = async (card: DigitalCard) => {
    try {
      const res = await api.createCard({
        ...card,
        id: undefined,
        slug: `${card.slug}-copy-${Math.random().toString(36).slice(2, 5)}`,
        title: `${card.title} (Copy)`,
        status: 'draft',
      });
      if (isCloudSyncActive()) {
        await saveCardToCloud(res.card).catch(() => {});
      }
      notify('Card duplicated as draft.', 'success');
      await onReload();
      navigate(`/dashboard/cards/${res.card.id}/edit`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to duplicate card.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteCard(id).catch(() => {});
      if (isCloudSyncActive()) {
        await deleteCardFromCloud(id).catch(() => {});
      }
      setDeletingId(null);
      notify('Card deleted permanently.', 'success');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const cloudActive = isCloudSyncActive();

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">My Digital Cards</h1>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
              <Cloud className={`h-3.5 w-3.5 ${cloudActive ? 'text-emerald-500' : 'text-amber-500'}`} />
              <span>
                {cloudActive
                  ? 'Cloud backup active — your cards stay saved across every website update.'
                  : 'Sign in with Google for automatic cloud backup across all updates and devices.'}
              </span>
            </p>
          </div>
          <Link
            to="/dashboard/cards/new"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FF4D00] px-4 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4" /> New Card
          </Link>
        </div>

        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            placeholder="Search your cards by title, slug, or business name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 w-full rounded-xl border border-black/15 bg-white pl-10 pr-4 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15 dark:bg-[#151518]"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/15 bg-white p-10 text-center dark:border-white/15 dark:bg-[#151518]">
            <p className="text-sm font-semibold">No matching cards found.</p>
            <Link
              to="/dashboard/cards/new"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#FF4D00] px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Create Card
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((card) => (
              <div
                key={card.id}
                className="flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-zinc-900 dark:text-white">{card.title}</h2>
                      <p className="font-mono-data text-xs text-zinc-500">/card/{card.slug}</p>
                    </div>
                    <StatusBadge status={card.status} />
                  </div>
                  <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">
                    {card.profile.fullName} · {card.business.businessName}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Template: {card.templateId} · v{card.version}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-black/10 pt-4 dark:border-white/10">
                  <Link
                    to={`/dashboard/cards/${card.id}/edit`}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#FF4D00] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(card)}
                    className="rounded-lg border border-black/15 px-3 py-1.5 text-xs font-medium dark:border-white/15"
                  >
                    {card.status === 'published' ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrCard(card)}
                    title="QR Code"
                    aria-label={`QR code for ${card.title}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-[#FF4D00] dark:border-white/15 dark:text-zinc-200"
                  >
                    <QrCode className="h-3.5 w-3.5 text-[#FF4D00]" />
                    <span>QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNfcCard(card)}
                    title="NFC Setup"
                    aria-label={`NFC setup for ${card.title}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-black/15 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:border-[#FF4D00] dark:border-white/15 dark:text-zinc-200"
                  >
                    <Wifi className="h-3.5 w-3.5 text-[#FF4D00]" />
                    <span>NFC</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareCard(card)}
                    aria-label={`Share ${card.title}`}
                    className="rounded-lg border border-black/15 p-1.5 text-zinc-600 dark:border-white/15 dark:text-zinc-300"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const vcf = generateVCardString(card);
                      const blob = new Blob([vcf], { type: 'text/vcard' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${card.slug}.vcf`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    aria-label={`Download vCard for ${card.title}`}
                    className="rounded-lg border border-black/15 p-1.5 text-zinc-600 dark:border-white/15 dark:text-zinc-300"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicate(card)}
                    aria-label={`Duplicate ${card.title}`}
                    className="rounded-lg border border-black/15 p-1.5 text-zinc-600 dark:border-white/15 dark:text-zinc-300"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  {card.status === 'published' && (
                    <Link
                      to={`/card/${card.slug}`}
                      target="_blank"
                      aria-label={`Open live ${card.title}`}
                      className="rounded-lg border border-black/15 p-1.5 text-zinc-600 dark:border-white/15 dark:text-zinc-300"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeletingId(card.id)}
                    aria-label={`Delete ${card.title}`}
                    className="ml-auto rounded-lg p-1.5 text-zinc-400 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {deletingId === card.id && (
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs">
                    <span className="text-red-500 font-medium">Confirm delete "{card.title}"?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setDeletingId(null)}
                        className="rounded-md px-2 py-1 text-zinc-500"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(card.id)}
                        className="rounded-md bg-red-500 px-2.5 py-1 font-semibold text-white"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {qrCard && (
          <QRModal
            open={Boolean(qrCard)}
            onClose={() => setQrCard(null)}
            slug={qrCard.slug}
            title={qrCard.business.businessName || qrCard.title}
          />
        )}
        {nfcCard && (
          <NfcSetupModal
            open={Boolean(nfcCard)}
            onClose={() => setNfcCard(null)}
            slug={nfcCard.slug}
            title={nfcCard.business.businessName || nfcCard.title}
          />
        )}
        {shareCard && (
          <ShareModal
            open={Boolean(shareCard)}
            onClose={() => setShareCard(null)}
            slug={shareCard.slug}
            fullName={shareCard.profile.fullName}
            businessName={shareCard.business.businessName}
            onOpenQr={() => {
              const target = shareCard;
              setShareCard(null);
              setQrCard(target);
            }}
          />
        )}
      </div>
    </PageTransition>
  );
}

function OrdersView({
  products,
  orders,
  onReload,
}: {
  products: ProductItem[];
  orders: OrderRecord[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [quantity, setQuantity] = useState(1);
  const [shippingAddress, setShippingAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [upiOrderId, setUpiOrderId] = useState<string | null>(null);
  const [upiReference, setUpiReference] = useState('');
  const [proofNote, setProofNote] = useState('');

  useEffect(() => {
    if (!selectedProductId && products[0]) setSelectedProductId(products[0].id);
  }, [products, selectedProductId]);

  const selectedProduct = products.find((p) => p.id === selectedProductId);

  const handleOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProductId) return;
    setSubmitting(true);
    try {
      const res = await api.createOrder({
        productId: selectedProductId,
        quantity,
        shippingAddress,
        notes,
        idempotencyKey: `${selectedProductId}-${Date.now()}`,
      });
      if (isCloudSyncActive()) {
        void saveOrderToCloud(res.order);
      }
      notify(`Order ${res.order.id} placed. Submit your manual UPI reference to confirm.`, 'success');
      setShippingAddress('');
      setNotes('');
      setUpiOrderId(res.order.id);
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to place order.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOrderUpiSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!upiOrderId) return;
    try {
      await api.submitManualUpi({
        targetType: 'order',
        targetId: upiOrderId,
        upiReference,
        proofNote,
      });
      notify('UPI reference submitted for manual verification.', 'success');
      setUpiOrderId(null);
      setUpiReference('');
      setProofNote('');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment submission failed.', 'error');
    }
  };

  return (
    <PageTransition>
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold">One-Time Physical Card Orders</h1>
          <p className="text-xs text-zinc-500">
            Printed Business Cards, Smart NFC Cards, and Signature Metal NFC Cards are one-time hardware purchases.
          </p>
        </div>

        {/* Order Form */}
        <form
          onSubmit={handleOrder}
          className="rounded-2xl border border-black/10 bg-white p-6 space-y-5 dark:border-white/10 dark:bg-[#151518]"
        >
          <h2 className="text-base font-bold">Place Hardware Order</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {products.map((prod) => {
              const selected = selectedProductId === prod.id;
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => setSelectedProductId(prod.id)}
                  className={`rounded-xl border p-4 text-left transition-all ${
                    selected
                      ? 'border-[#FF4D00] bg-[#FF4D00]/10'
                      : 'border-black/10 dark:border-white/10'
                  }`}
                >
                  <p className="font-mono-data text-[11px] text-[#FF4D00]">{prod.sku}</p>
                  <p className="mt-1 text-sm font-bold">{prod.name}</p>
                  <p className="mt-2 text-lg font-extrabold tabular-nums">
                    {formatInrFromMinor(prod.priceMinor)}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {prod.stockAvailable === null ? 'Made to order' : `${prod.stockAvailable} in stock`}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="ord-qty" className="block text-xs font-medium">Quantity</label>
              <input
                id="ord-qty"
                type="number"
                min={1}
                max={100}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="ord-addr" className="block text-xs font-medium">Full Shipping Address *</label>
              <input
                id="ord-addr"
                type="text"
                required
                minLength={6}
                placeholder="Street, City, State, PIN Code"
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm dark:border-white/15"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ord-notes" className="block text-xs font-medium">Card Print / Slug Note (optional)</label>
            <input
              id="ord-notes"
              type="text"
              placeholder="e.g. Link NFC tag to /card/nesorx-ai"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm dark:border-white/15"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-black/10 pt-4 dark:border-white/10">
            <div>
              <p className="text-xs text-zinc-500">Order Total (One-Time Purchase)</p>
              <p className="text-xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
                {selectedProduct ? formatInrFromMinor(selectedProduct.priceMinor * quantity) : '—'}
              </p>
            </div>
            <button
              type="submit"
              disabled={submitting || !selectedProductId}
              className="min-h-[44px] rounded-xl bg-[#FF4D00] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E04400] disabled:opacity-60"
            >
              {submitting ? 'Creating Order…' : 'Place One-Time Order'}
            </button>
          </div>
        </form>

        {/* Submit UPI Reference for Order */}
        {upiOrderId && (
          <form
            onSubmit={handleOrderUpiSubmit}
            className="rounded-2xl border border-[#FF4D00] bg-[#FF4D00]/[0.04] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Submit Manual UPI Reference for Order {upiOrderId}</h2>
              <button type="button" onClick={() => setUpiOrderId(null)} className="text-xs text-zinc-500">
                Cancel
              </button>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              {BRAND_CONTACT.upiNote}. Your order moves to confirmed once an admin verifies your UPI transaction ID.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <input
                type="text"
                required
                minLength={6}
                placeholder="UPI UTR / Reference Number *"
                value={upiReference}
                onChange={(e) => setUpiReference(e.target.value)}
                className="h-11 rounded-xl border border-black/15 bg-white px-3.5 text-sm dark:border-white/15 dark:bg-[#0C0C0D]"
              />
              <input
                type="text"
                placeholder="Sender UPI ID or note (optional)"
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
                className="h-11 rounded-xl border border-black/15 bg-white px-3.5 text-sm dark:border-white/15 dark:bg-[#0C0C0D]"
              />
            </div>
            <button type="submit" className="rounded-xl bg-[#FF4D00] px-4 py-2 text-xs font-semibold text-white">
              Submit UPI Reference for Review
            </button>
          </form>
        )}

        {/* Order History */}
        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#151518]">
          <h2 className="text-base font-bold">Your Orders ({orders.length})</h2>
          {orders.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-500">You have not placed any hardware orders yet.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {orders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-black/10 p-4 dark:border-white/10"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-data text-xs font-bold">{ord.id}</span>
                      <StatusBadge status={ord.status} />
                      <StatusBadge status={ord.paymentStatus} />
                    </div>
                    <p className="mt-1 text-sm font-semibold">
                      {ord.productName} × {ord.quantity}
                    </p>
                    <p className="text-xs text-zinc-500">{ord.shippingAddress}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-base font-bold tabular-nums">
                      {formatInrFromMinor(ord.totalPriceMinor)}
                    </span>
                    {ord.paymentStatus === 'pending' && (
                      <button
                        type="button"
                        onClick={() => setUpiOrderId(ord.id)}
                        className="rounded-lg bg-[#FF4D00] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Pay via Manual UPI
                      </button>
                    )}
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

function SubscriptionView({
  subscription,
}: {
  subscription: SubscriptionRecord | null;
}) {
  const { user, notify } = useApp();
  const [searchParams] = useSearchParams();
  const initialPlan = (searchParams.get('plan') as PlanId) || 'pro';
  const initialCycle = (searchParams.get('cycle') as BillingCycle) || 'monthly';

  const [selectedPlan, setSelectedPlan] = useState<PlanId>(
    ['free', 'pro', 'business', 'premium'].includes(initialPlan) ? initialPlan : 'pro',
  );
  const [cycle, setCycle] = useState<BillingCycle>(initialCycle === 'yearly' ? 'yearly' : 'monthly');

  const activePlanObj =
    SUBSCRIPTION_PLANS.find((p) => p.id === selectedPlan) || SUBSCRIPTION_PLANS[1];
  const amountInr = calculatePlanPrice(selectedPlan, cycle);

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Plans & Upgrade</h1>
            <p className="text-sm text-zinc-500">
              Current active tier: <strong className="uppercase text-[#FF4D00]">{subscription?.planId || 'free'}</strong>
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-black/10 bg-white p-1 dark:border-white/10 dark:bg-[#141417]">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                cycle === 'monthly' ? 'bg-[#FF4D00] text-white' : 'text-zinc-500'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setCycle('yearly')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                cycle === 'yearly' ? 'bg-[#FF4D00] text-white' : 'text-zinc-500'
              }`}
            >
              Yearly
            </button>
          </div>
        </div>

        {/* Plan Selector */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const price = cycle === 'yearly' ? plan.yearlyPriceInr : plan.monthlyPriceInr;
            const active = selectedPlan === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setSelectedPlan(plan.id)}
                className={`rounded-2xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-[#FF4D00] bg-[#FF4D00]/[0.06]'
                    : 'border-black/10 bg-white dark:border-white/10 dark:bg-[#141417]'
                }`}
              >
                <p className="text-sm font-bold">{plan.name}</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {price === 0 ? '₹0' : `₹${price.toLocaleString('en-IN')}`}
                </p>
                <p className="mt-1 text-xs text-zinc-500">{plan.tagline}</p>
              </button>
            );
          })}
        </div>

        {selectedPlan === 'free' ? (
          <div className="rounded-2xl border border-black/10 bg-white p-6 text-sm text-zinc-600 dark:border-white/10 dark:bg-[#141417] dark:text-zinc-300">
            Your Free 60-day trial includes core digital card creation, QR downloads, and sharing tools. Select Pro, Business, or Premium above to contact our team for an upgrade.
          </div>
        ) : (
          <ContactUpgradeCard
            key={`${selectedPlan}-${cycle}`}
            planId={selectedPlan}
            planName={activePlanObj.name}
            cycle={cycle}
            amountInr={amountInr}
            defaultName={user?.fullName || ''}
            defaultEmail={user?.email || ''}
            defaultPhone={user?.phone || ''}
            onSubmitted={() => notify('Upgrade callback request sent to NesorX AI team.', 'success')}
          />
        )}
      </div>
    </PageTransition>
  );
}

function PaymentsView({ payments }: { payments: PaymentRecord[] }) {
  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Payments & Invoices</h1>
            <p className="text-xs text-zinc-500">Audit trail of every manual UPI submission and verification decision.</p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 rounded-xl border border-black/15 px-3.5 py-2 text-xs font-medium dark:border-white/15"
          >
            <Printer className="h-3.5 w-3.5" /> Print Statement
          </button>
        </div>

        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#151518]">
          {payments.length === 0 ? (
            <p className="text-xs text-zinc-500">No payment records submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {payments.map((pay) => (
                <div
                  key={pay.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-black/10 p-4 dark:border-white/10"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-data text-xs font-bold">{pay.id}</span>
                      <StatusBadge status={pay.status} />
                    </div>
                    <p className="mt-1 text-sm font-semibold capitalize">
                      {pay.targetType} {pay.planId ? `(${pay.planId} · ${pay.billingCycle})` : pay.targetId}
                    </p>
                    <p className="font-mono-data text-xs text-zinc-500">
                      UPI Ref: {pay.upiReference} · {new Date(pay.createdAt).toLocaleString()}
                    </p>
                    {pay.rejectionReason && (
                      <p className="mt-1 text-xs text-red-500">Rejection reason: {pay.rejectionReason}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-base font-bold tabular-nums">{formatInrFromMinor(pay.amountMinor)}</p>
                    <p className="text-[11px] text-zinc-500">Manual UPI</p>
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

function SupportView({
  notifications,
  tickets,
  onReload,
}: {
  notifications: NotificationItem[];
  tickets: SupportTicket[];
  onReload: () => Promise<void>;
}) {
  const { notify } = useApp();
  const [category, setCategory] = useState<SupportTicket['category']>('digital_card');
  const [priority, setPriority] = useState<SupportTicket['priority']>('medium');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleMarkRead = async (id: string) => {
    await api.markNotificationRead(id);
    await onReload();
  };

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.createSupportTicket({ category, priority, subject, description });
      if (isCloudSyncActive() && res.ticket) {
        void saveSupportTicketToCloud(res.ticket);
      }
      notify('Support ticket submitted.', 'success');
      setSubject('');
      setDescription('');
      await onReload();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to submit ticket.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Notifications & Support</h1>

        {/* Notifications */}
        <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#151518]">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#FF4D00]" />
            <h2 className="text-base font-bold">Notifications ({notifications.length})</h2>
          </div>
          <div className="mt-4 space-y-2.5">
            {notifications.length === 0 ? (
              <p className="text-xs text-zinc-500">All caught up.</p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-xs ${
                    n.read
                      ? 'border-black/10 opacity-70 dark:border-white/10'
                      : 'border-[#FF4D00]/40 bg-[#FF4D00]/[0.04]'
                  }`}
                >
                  <div>
                    <p className="font-semibold">{n.title}</p>
                    <p className="mt-0.5 text-zinc-600 dark:text-zinc-400">{n.message}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-black/15 px-2 py-1 font-medium dark:border-white/15"
                    >
                      <Check className="h-3 w-3" /> Read
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* New Support Ticket */}
        <form
          onSubmit={handleCreateTicket}
          className="rounded-2xl border border-black/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#151518]"
        >
          <h2 className="text-base font-bold">Open a Support Ticket</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <select
              aria-label="Ticket category"
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
              className="h-10 rounded-xl border border-black/15 bg-white px-3 text-xs dark:border-white/15 dark:bg-[#0C0C0D]"
            >
              <option value="digital_card">Digital Card</option>
              <option value="qr_code">QR Code</option>
              <option value="payment">UPI Payment Verification</option>
              <option value="subscription">Subscription</option>
              <option value="physical_card">Physical NFC / Metal Card</option>
              <option value="account">Account</option>
              <option value="technical">Technical</option>
            </select>
            <select
              aria-label="Ticket priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as SupportTicket['priority'])}
              className="h-10 rounded-xl border border-black/15 bg-white px-3 text-xs dark:border-white/15 dark:bg-[#0C0C0D]"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>
          </div>
          <input
            type="text"
            required
            minLength={4}
            placeholder="Subject *"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm dark:border-white/15"
          />
          <textarea
            rows={3}
            required
            minLength={10}
            placeholder="Describe your issue or order reference…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-black/15 bg-transparent p-3.5 text-sm dark:border-white/15"
          />
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#FF4D00] px-5 py-2.5 text-xs font-semibold text-white"
          >
            {submitting ? 'Submitting…' : 'Submit Support Ticket'}
          </button>
        </form>

        {/* Ticket List */}
        {tickets.length > 0 && (
          <div className="space-y-3">
            {tickets.map((t) => (
              <div
                key={t.id}
                className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#151518]"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold">{t.subject}</p>
                  <StatusBadge status={t.status} />
                </div>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{t.description}</p>
                {t.replies.map((rep) => (
                  <div key={rep.id} className="mt-3 rounded-xl bg-black/5 p-3 text-xs dark:bg-white/5">
                    <p className="font-semibold">
                      {rep.senderName} ({rep.senderRole})
                    </p>
                    <p className="mt-1">{rep.message}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </PageTransition>
  );
}

function ProfileSecurityView({ onUserUpdated }: { onUserUpdated: (u: any) => void }) {
  const { user, notify } = useApp();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [businessName, setBusinessName] = useState(user?.businessName || '');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'hi'>(user?.preferredLanguage || 'en');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.updateProfile({ fullName, phone, businessName, preferredLanguage });
      onUserUpdated(res.user);
      notify('Profile updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Profile update failed.', 'error');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      notify('Password rotated successfully.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Password change failed.', 'error');
    }
  };

  const handleExportAccount = async () => {
    const bundle = await api.exportAccountData();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nesorx-account-export.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Personal account export downloaded.', 'success');
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Profile & Account Security</h1>

        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-black/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#151518]"
        >
          <h2 className="text-base font-bold">Account Details</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium">Full Name</label>
              <input
                id="prof-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-medium">Phone / WhatsApp</label>
              <input
                id="prof-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15"
              />
            </div>
            <div>
              <label htmlFor="prof-biz" className="block text-xs font-medium">Business Name</label>
              <input
                id="prof-biz"
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15"
              />
            </div>
            <div>
              <label htmlFor="prof-lang" className="block text-xs font-medium">Preferred Language</label>
              <select
                id="prof-lang"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as 'en' | 'hi')}
                className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#0C0C0D]"
              >
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </div>
          </div>
          <button type="submit" className="rounded-xl bg-[#FF4D00] px-5 py-2.5 text-xs font-semibold text-white">
            Save Profile
          </button>
        </form>

        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl border border-black/10 bg-white p-6 space-y-4 dark:border-white/10 dark:bg-[#151518]"
        >
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#FF4D00]" />
            <h2 className="text-base font-bold">Change Password</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <input
              type="password"
              required
              placeholder="Current Password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-11 rounded-xl border border-black/15 bg-transparent px-3.5 text-sm dark:border-white/15"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="New Password (8+ chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-11 rounded-xl border border-black/15 bg-transparent px-3.5 text-sm dark:border-white/15"
            />
          </div>
          <button type="submit" className="rounded-xl border border-black/15 px-4 py-2.5 text-xs font-semibold dark:border-white/15">
            Update Password
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#151518]">
          <div>
            <h2 className="text-base font-bold">Export Personal Data (JSON)</h2>
            <p className="text-xs text-zinc-500">Download a portable JSON archive of your account, cards, orders, and payments.</p>
          </div>
          <button
            type="button"
            onClick={handleExportAccount}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 px-4 py-2.5 text-xs font-semibold dark:border-white/15"
          >
            <Download className="h-4 w-4" /> Download JSON Export
          </button>
        </div>
      </div>
    </PageTransition>
  );
}
