import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  Download,
  ExternalLink,
  Languages,
  Layers,
  QrCode,
  Sparkles,
} from 'lucide-react';
import { BRAND_CONTACT, CARD_TEMPLATES, SUBSCRIPTION_PLANS } from '../../constants/plans';
import { Interactive3DCard } from '../../components/animations/Interactive3DCard';
import { PageTransition } from '../../components/animations/PageTransition';
import { ScrollReveal } from '../../components/animations/ScrollReveal';
import { api } from '../../api/client';
import type { ProductItem } from '../../types';
import { formatInrFromMinor } from '../../utils/cardLogic';
import { useApp } from '../../contexts/AppContext';

const FAQS = [
  {
    q: 'How do people open my digital card without an app?',
    a: 'Every card gets a permanent link (/card/your-slug), a scannable QR code in your dashboard, and an NFC-ready URL. Anyone on Android or iPhone can tap or scan to save your contact in seconds.',
  },
  {
    q: 'Where do I find my QR Code and NFC Setup?',
    a: 'To keep your public digital card clean and fast on mobile, QR Code download and NFC setup live inside Card Studio and My Cards in your dashboard.',
  },
  {
    q: 'How do I upgrade to Pro, Business, or Premium?',
    a: 'Simply select your plan on the Pricing page or in your dashboard to call or WhatsApp our team directly at +91 73035 87948, or request a callback.',
  },
  {
    q: 'What can the built-in AI assistants help with?',
    a: 'Each public card includes a dedicated assistant that answers strictly about that business. Customers get a personal assistant for analytics and bio copy, and admins get a full platform copilot.',
  },
];

export function HomePage() {
  const { uiLang } = useApp();
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    api
      .getProducts()
      .then((res) => setProducts(res.products))
      .catch(() => {});
  }, []);

  return (
    <PageTransition>
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-[#F8FAFC] dark:border-white/10 dark:bg-[#090B12]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[780px] -translate-x-1/2 rounded-full opacity-30 blur-3xl dark:opacity-25"
          style={{
            background: 'radial-gradient(circle, rgba(79,70,229,0.5) 0%, rgba(13,148,136,0.28) 45%, transparent 72%)',
          }}
        />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <p className="text-sm font-semibold text-[#4F46E5] dark:text-[#818CF8]">
                {BRAND_CONTACT.brandName}
              </p>

              <h1
                className="mt-3 text-4xl font-bold tracking-[-0.03em] text-zinc-900 sm:text-5xl lg:text-[3.5rem] lg:leading-[1.06] dark:text-white"
                style={{ textWrap: 'balance' }}
              >
                {uiLang === 'hi'
                  ? 'एक टैप। एक स्कैन। आपकी पूरी बिज़नेस पहचान।'
                  : 'One tap. One scan. Your complete business identity.'}
              </h1>

              <p className="mt-5 max-w-lg text-base leading-relaxed text-zinc-600 sm:text-lg dark:text-zinc-400">
                {uiLang === 'hi'
                  ? 'मोबाइल-फ्रेंडली डिजिटल बिज़नेस कार्ड, QR और NFC ट्रैकिंग, और हर कार्ड के लिए स्मार्ट AI असिस्टेंट।'
                  : 'Mobile-first digital business cards with dedicated AI assistants, real QR scan and contact save analytics, and smart NFC hardware built for modern teams.'}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-5">
                <Link
                  to="/signup"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#4F46E5] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] whitespace-nowrap"
                >
                  <span>Create Free Card</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <Link
                  to="/card/nesorx-ai"
                  className="inline-flex min-h-[48px] items-center gap-1.5 text-sm font-semibold text-zinc-800 transition-colors hover:text-[#4F46E5] dark:text-zinc-200 dark:hover:text-[#4F46E5] dark:hover:text-[#818CF8] whitespace-nowrap"
                >
                  <span>View live card</span>
                  <ExternalLink className="h-4 w-4" />
                </Link>
              </div>

              <div className="mt-12 grid grid-cols-3 gap-6 border-t border-zinc-200 pt-7 dark:border-white/10">
                <div>
                  <p className="text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">
                    {CARD_TEMPLATES.length}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">Card templates</p>
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">
                    60 days
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">Free trial</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-zinc-900 dark:text-white">
                    EN / हिं
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">Bilingual support</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-3xl border border-zinc-200 bg-white p-4 sm:p-8 dark:border-white/10 dark:bg-[#111524]">
                <Interactive3DCard
                  fullName={BRAND_CONTACT.founders}
                  businessName={BRAND_CONTACT.companyName}
                  jobTitle="Founders & AI Architects"
                  email={BRAND_CONTACT.email}
                  phone={BRAND_CONTACT.whatsappFormatted}
                  location={BRAND_CONTACT.location}
                  slug="nesorx-ai"
                  accentColor="#4F46E5"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CAPABILITIES */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <ScrollReveal>
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-[-0.02em] text-zinc-900 sm:text-4xl dark:text-white">
              Clean on mobile. Smart behind the scenes.
            </h2>
            <p className="mt-3 text-base text-zinc-600 dark:text-zinc-400">
              Visitors get a fast, clutter-free card focused on saving your contact and chatting with your assistant. You get QR codes, NFC setup, and real-time metrics inside your dashboard.
            </p>
          </div>
        </ScrollReveal>

        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3">
          <ScrollReveal delay={0.04} className="md:col-span-2">
            <div className="h-full rounded-2xl border border-slate-200 bg-gradient-to-br from-indigo-500/[0.06] via-white to-teal-500/[0.05] p-8 dark:border-white/10 dark:from-indigo-500/[0.12] dark:via-[#111524] dark:to-teal-500/[0.08]">
              <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <h3 className="mt-5 text-xl font-bold text-zinc-900 dark:text-white">
                Dedicated AI assistant for every card, customer, and admin
              </h3>
              <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Visitors can ask questions directly on your card and receive answers strictly from your business profile. Inside your dashboard, your personal assistant helps analyze scans and write bilingual bios.
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.08}>
            <div className="h-full rounded-2xl border border-slate-200 bg-white p-8 dark:border-white/10 dark:bg-[#111524]">
              <QrCode className="h-5 w-5 text-teal-600 dark:text-teal-400" />
              <h3 className="mt-5 text-xl font-bold text-zinc-900 dark:text-white">
                Real QR & save tracking
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Track every QR scan, saved contact, share, WhatsApp click, call, email, and AI chat inside your customer dashboard.
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.12}>
            <div className="h-full rounded-2xl border border-slate-200 bg-white p-8 dark:border-white/10 dark:bg-[#111524]">
              <Download className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="mt-5 text-xl font-bold text-zinc-900 dark:text-white">
                One-tap contact save
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Thumb-friendly Save Contact and Share actions on every screen size with instant vCard download and zero clutter.
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.16}>
            <div className="h-full rounded-2xl border border-slate-200 bg-white p-8 dark:border-white/10 dark:bg-[#111524]">
              <Languages className="h-5 w-5 text-sky-600 dark:text-sky-400" />
              <h3 className="mt-5 text-xl font-bold text-zinc-900 dark:text-white">
                English & Hindi ready
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Publish bilingual profiles with full Devanagari support and instant language switching right on your card.
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.2}>
            <div className="h-full rounded-2xl border border-slate-200 bg-white p-8 dark:border-white/10 dark:bg-[#111524]">
              <Layers className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <h3 className="mt-5 text-xl font-bold text-zinc-900 dark:text-white">
                30 live studio templates
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Switch designs, configure QR & NFC tools, and preview on mobile or desktop with autosave and version history.
              </p>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* PHYSICAL HARDWARE */}
      {products.length > 0 && (
        <section className="border-y border-zinc-200 bg-white py-20 dark:border-white/10 dark:bg-[#111524]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-3xl font-bold tracking-[-0.02em] text-zinc-900 dark:text-white">
                  Printed, NFC & Metal editions
                </h2>
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                  One-time physical cards paired to your permanent digital link.
                </p>
              </div>
              <Link
                to="/services"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline"
              >
                <span>View all hardware</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              {products.map((product, i) => (
                <ScrollReveal key={product.id} delay={i * 0.06}>
                  <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-[#FAFAFA] dark:border-white/10 dark:bg-[#090B12]">
                    <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-900">
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-6">
                      <div>
                        <h3 className="text-lg font-bold text-zinc-900 dark:text-white">
                          {product.name}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                          {product.description}
                        </p>
                      </div>
                      <div className="mt-5 flex items-center justify-between border-t border-zinc-200 pt-4 dark:border-white/10">
                        <span className="text-lg font-bold tabular-nums text-zinc-900 dark:text-white">
                          {formatInrFromMinor(product.priceMinor)}
                        </span>
                        <Link
                          to="/dashboard/orders"
                          className="text-sm font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline"
                        >
                          Order →
                        </Link>
                      </div>
                    </div>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <h2 className="text-3xl font-bold tracking-[-0.02em] text-zinc-900 dark:text-white">
          Live in three simple steps
        </h2>
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {[
            {
              step: '1',
              title: 'Create your card',
              desc: 'Pick your link, choose one of 30 designs, and add your contact details in English or Hindi.',
            },
            {
              step: '2',
              title: 'Configure QR & NFC',
              desc: 'Download your trackable QR code or copy your NFC link right from Card Studio or My Cards.',
            },
            {
              step: '3',
              title: 'Track every connection',
              desc: 'See exact QR scans, contact saves, shares, clicks, and AI chats from your dashboard.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-zinc-200 bg-white p-7 dark:border-white/10 dark:bg-[#111524]"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#4F46E5]/10 text-sm font-bold tabular-nums text-[#4F46E5] dark:text-[#818CF8]">
                {item.step}
              </span>
              <h3 className="mt-4 text-lg font-bold text-zinc-900 dark:text-white">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* PRICING PREVIEW */}
      <section className="border-y border-zinc-200 bg-white py-20 dark:border-white/10 dark:bg-[#111524]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl font-bold tracking-[-0.02em] text-zinc-900 dark:text-white">
                Simple plans for every stage
              </h2>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                Start free for 60 days. Contact us directly whenever you are ready to upgrade.
              </p>
            </div>
            <Link to="/pricing" className="text-sm font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline">
              Compare all plans →
            </Link>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {SUBSCRIPTION_PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`flex flex-col justify-between rounded-2xl border p-6 ${
                  plan.highlighted
                    ? 'border-[#4F46E5] bg-[#4F46E5]/[0.03]'
                    : 'border-zinc-200 bg-[#FAFAFA] dark:border-white/10 dark:bg-[#090B12]'
                }`}
              >
                <div>
                  <h3 className="text-lg font-bold text-zinc-900 dark:text-white">{plan.name}</h3>
                  <p className="mt-3 text-3xl font-bold tabular-nums text-zinc-900 dark:text-white">
                    {plan.monthlyPriceInr === 0
                      ? '₹0'
                      : `₹${plan.monthlyPriceInr.toLocaleString('en-IN')}`}
                    <span className="text-xs font-normal text-zinc-500">
                      {plan.monthlyPriceInr === 0 ? ' / 60 days' : ' / mo'}
                    </span>
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {plan.tagline}
                  </p>
                </div>

                <Link
                  to={plan.id === 'free' ? '/signup' : `/pricing?plan=${plan.id}`}
                  className={`mt-6 inline-flex min-h-[42px] items-center justify-center rounded-xl px-4 text-xs font-semibold transition-colors ${
                    plan.highlighted
                      ? 'bg-[#4F46E5] text-white hover:bg-[#4338CA]'
                      : 'border border-zinc-300 text-zinc-900 hover:bg-zinc-100 dark:border-white/15 dark:text-white dark:hover:bg-white/5'
                  }`}
                >
                  {plan.id === 'free' ? 'Start Free' : `Upgrade to ${plan.name}`}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-4xl px-4 py-20 sm:px-6 lg:px-8">
        <h2 className="text-center text-3xl font-bold tracking-[-0.02em] text-zinc-900 dark:text-white">
          Frequently asked questions
        </h2>
        <div className="mt-10 divide-y divide-zinc-200 rounded-2xl border border-zinc-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#111524]">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="px-6 py-5">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-zinc-900 dark:text-white"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-180 text-[#4F46E5] dark:text-[#818CF8]' : 'text-zinc-400'}`}
                  />
                </button>
                {isOpen && (
                  <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl border border-indigo-500/20 bg-gradient-to-br from-[#0F172A] via-[#1E1B4B] to-[#0D2B3E] p-8 text-white sm:p-14">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h2 className="text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
                Ready to build your digital identity?
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-zinc-400 sm:text-base">
                Create your free card in minutes, track every QR scan and saved contact, and talk directly to our team whenever you want to upgrade.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-4">
                <Link
                  to="/signup"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#4F46E5] px-6 text-sm font-semibold text-white hover:bg-[#4338CA]"
                >
                  <span>Create Free Account</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href={`tel:${BRAND_CONTACT.whatsappFormatted.replace(/[^\d+]/g, '')}`}
                  className="inline-flex min-h-[48px] items-center rounded-xl border border-white/15 px-5 text-sm font-semibold text-white hover:bg-white/10"
                >
                  Call {BRAND_CONTACT.whatsappFormatted}
                </a>
              </div>
            </div>
            <div className="lg:col-span-5">
              <img
                src="/assets/images/hero_nfc_metal_card_1797510420137.jpg"
                alt="NesorX NFC Metal Business Card"
                referrerPolicy="no-referrer"
                className="aspect-video w-full rounded-2xl border border-white/10 object-cover"
              />
            </div>
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
