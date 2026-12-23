import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CreditCard,
  IndianRupee,
  LayoutGrid,
  MessageCircle,
  Sparkles,
  Star,
  UtensilsCrossed,
  Wifi,
} from 'lucide-react';
import { api } from '../../api/client';
import { BRAND_CONTACT } from '../../constants/plans';
import type { ProductCategory, ProductItem } from '../../types';
import { formatInrFromMinor } from '../../utils/cardLogic';
import { PageTransition } from '../../components/animations/PageTransition';

const FILTERS: Array<{ id: 'all' | 'nfc' | 'stand' | 'material' | 'printed'; label: string }> = [
  { id: 'all', label: 'All Products' },
  { id: 'nfc', label: 'Smart NFC Cards' },
  { id: 'stand', label: 'Stands & Menus' },
  { id: 'material', label: 'Metal & Wooden' },
  { id: 'printed', label: 'Printed Packs' },
];

const LANDING_MODES = [
  {
    icon: MessageCircle,
    title: 'NFC WhatsApp Direct',
    desc: 'Tap opens your WhatsApp chat with a pre-filled enquiry message instantly.',
  },
  {
    icon: Star,
    title: 'Google Review Tap',
    desc: 'Send happy walk-in customers straight to your 5-star Google review box.',
  },
  {
    icon: IndianRupee,
    title: 'UPI Payment Redirect',
    desc: 'Launch UPI payment apps or Razorpay links with one tap at your counter.',
  },
  {
    icon: LayoutGrid,
    title: 'Product Catalogue',
    desc: 'Open your curated digital product catalogue with pricing and enquiry CTA.',
  },
  {
    icon: Calendar,
    title: 'Appointment Booking',
    desc: 'Route clients straight to your booking slot link for clinics, salons & coaches.',
  },
  {
    icon: UtensilsCrossed,
    title: 'Restaurant Menu Stand',
    desc: 'Tabletop NFC + QR stand for contactless digital menus & instant specials.',
  },
];

function matchesFilter(category: ProductCategory, filter: (typeof FILTERS)[number]['id']) {
  if (filter === 'all') return true;
  if (filter === 'material') return category === 'metal' || category === 'wooden';
  return category === filter;
}

export function NfcProductsPage() {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');

  useEffect(() => {
    api
      .getProducts()
      .then((res) => setProducts(res.products.filter((p) => p.active)))
      .catch(() => setProducts([]))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(
    () => products.filter((p) => matchesFilter(p.category, filter)),
    [products, filter],
  );

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-14">
        {/* Hero */}
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8 space-y-4">
            <p className="font-mono-data inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#4F46E5] dark:text-[#818CF8]">
              <Wifi className="h-3.5 w-3.5" />
              <span>Smart NFC Hardware &amp; Custom Landing Pages</span>
            </p>
            <h1 className="text-4xl font-extrabold tracking-tight text-zinc-900 sm:text-5xl dark:text-white">
              Tap Once. Review, Pay, Book, or Open Your Menu.
            </h1>
            <p className="max-w-2xl text-base text-zinc-600 dark:text-zinc-400">
              Precision NFC cards in matte PVC, CNC metal, and eco walnut wood — paired with custom NFC landing modes you switch anytime inside Card Studio without reprinting.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-wrap gap-3 lg:justify-end">
            <Link
              to="/dashboard/orders"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#4F46E5] px-5 text-sm font-semibold text-white hover:bg-[#4338CA]"
            >
              <span>Order Hardware</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/dashboard/cards/new"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-black/15 px-5 text-sm font-semibold hover:border-[#4F46E5] dark:border-white/15"
            >
              <Sparkles className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
              <span>Build Landing Page</span>
            </Link>
          </div>
        </section>

        {/* Custom NFC Landing Modes */}
        <section className="rounded-3xl border border-black/10 bg-white p-6 sm:p-8 dark:border-white/10 dark:bg-[#121215]">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                Custom NFC Landing Page Modes
              </h2>
              <p className="mt-1 text-xs text-zinc-500">
                Change what happens when a customer taps your NFC card right from Card Studio → Identity &amp; NFC Landing.
              </p>
            </div>
            <Link
              to="/dashboard/cards"
              className="text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline"
            >
              Configure on My Cards →
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LANDING_MODES.map((mode) => {
              const Icon = mode.icon;
              return (
                <div
                  key={mode.title}
                  className="rounded-2xl border border-black/10 bg-zinc-50 p-4 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4F46E5]/10 text-[#4F46E5] dark:text-[#818CF8]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-zinc-900 dark:text-white">
                    {mode.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {mode.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Filter & Products Grid */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-bold text-zinc-900 dark:text-white">
              Metal, PVC, Wooden &amp; Smart NFC Catalogue
            </h2>
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    filter === f.id
                      ? 'bg-[#4F46E5] text-white'
                      : 'border border-black/10 bg-white text-zinc-700 hover:border-[#4F46E5] dark:border-white/10 dark:bg-[#111524] dark:text-zinc-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-[24vh] items-center justify-center rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#111524]">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#4F46E5] border-t-transparent" />
            </div>
          ) : visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-black/15 p-10 text-center text-sm text-zinc-500 dark:border-white/15">
              No products available in this category right now.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((product) => {
                const waText = encodeURIComponent(
                  `Hi NESORX, I want to order "${product.name}" (${formatInrFromMinor(product.priceMinor)}). Please share customization details.`,
                );
                return (
                  <article
                    key={product.id}
                    className="flex flex-col justify-between overflow-hidden rounded-2xl border border-black/10 bg-white transition-transform hover:-translate-y-0.5 dark:border-white/10 dark:bg-[#141417]"
                  >
                    <div>
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-900">
                        {product.imageUrl ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-zinc-600">
                            <CreditCard className="h-10 w-10" />
                          </div>
                        )}
                        <span className="absolute left-3 top-3 rounded-md bg-black/75 px-2.5 py-1 font-mono-data text-[10px] font-bold uppercase text-white backdrop-blur-sm">
                          {product.category}
                        </span>
                      </div>
                      <div className="p-5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-bold text-zinc-900 dark:text-white">
                            {product.name}
                          </h3>
                          <span className="shrink-0 font-mono-data text-[10px] text-zinc-400">
                            {product.sku}
                          </span>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                          {product.description}
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-black/10 p-5 pt-4 space-y-3 dark:border-white/10">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-[11px] text-zinc-500">One-Time Price</p>
                          <p className="text-2xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
                            {formatInrFromMinor(product.priceMinor)}
                          </p>
                        </div>
                        <span className="text-[11px] font-medium text-emerald-500">
                          Custom Branding
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Link
                          to="/dashboard/orders"
                          className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#4F46E5] px-3 text-xs font-semibold text-white hover:bg-[#4338CA]"
                        >
                          Order Now
                        </Link>
                        <a
                          href={`https://wa.me/91${BRAND_CONTACT.whatsappRaw}?text=${waText}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </PageTransition>
  );
}
