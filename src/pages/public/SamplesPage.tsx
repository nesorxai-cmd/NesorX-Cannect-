import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Eye, ExternalLink, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../../api/client';
import { BRAND_CONTACT, CARD_TEMPLATES } from '../../constants/plans';
import { PageTransition } from '../../components/animations/PageTransition';
import { DigitalCardRenderer } from '../../components/cards/DigitalCardRenderer';
import { modalVariants } from '../../animations/animationPresets';
import type { DigitalCard, IndustryCategory, PlanId, TemplateId } from '../../types';

const CATEGORIES: Array<{ id: 'all' | IndustryCategory; label: string }> = [
  { id: 'all', label: `All (${CARD_TEMPLATES.length})` },
  { id: 'startup', label: 'Startup' },
  { id: 'corporate', label: 'Corporate' },
  { id: 'consultant', label: 'Consultant' },
  { id: 'real-estate', label: 'Real Estate' },
  { id: 'restaurant', label: 'Cafe & Food' },
  { id: 'shop-owner', label: 'Retail & Studio' },
  { id: 'creator', label: 'Creator' },
  { id: 'individual', label: 'Individual' },
];

const TIER_FILTERS: Array<{ id: 'all' | PlanId; label: string }> = [
  { id: 'all', label: 'All Tiers (30)' },
  { id: 'free', label: 'Free (6)' },
  { id: 'pro', label: 'Pro (9)' },
  { id: 'business', label: 'Business (9)' },
  { id: 'premium', label: 'Premium (6)' },
];

const TIER_BADGE_CLASSES: Record<PlanId, string> = {
  free: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300',
  pro: 'bg-[#4F46E5]/15 text-[#4F46E5] dark:text-[#818CF8]',
  business: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
  premium: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
};

export function SamplesPage() {
  const [category, setCategory] = useState<'all' | IndustryCategory>('all');
  const [tierFilter, setTierFilter] = useState<'all' | PlanId>('all');
  const [query, setQuery] = useState('');
  const [previewTemplateId, setPreviewTemplateId] = useState<TemplateId | null>(null);
  const [liveDemos, setLiveDemos] = useState<DigitalCard[]>([]);

  useEffect(() => {
    api
      .getSamples()
      .then((res) => setLiveDemos(res.cards))
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    return CARD_TEMPLATES.filter((t) => {
      const catOk = category === 'all' || t.category === category;
      const tierOk = tierFilter === 'all' || t.requiredPlan === tierFilter;
      const q = query.trim().toLowerCase();
      const qOk = !q || t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q);
      return catOk && tierOk && qOk;
    });
  }, [category, tierFilter, query]);

  const makeDemoCardForTemplate = (templateId: TemplateId): DigitalCard => {
    const def = CARD_TEMPLATES.find((t) => t.id === templateId) || CARD_TEMPLATES[0];
    return {
      id: `preview_${templateId}`,
      ownerId: 'demo',
      slug: 'nesorx-ai',
      title: def.name,
      status: 'published',
      isPublic: true,
      templateId: def.id,
      language: 'bilingual',
      profile: {
        fullName: BRAND_CONTACT.founders,
        fullNameHi: 'भास्कर राजपूत / भूपेंद्र राजपूत',
        jobTitle: 'Founders · NesorX AI',
        jobTitleHi: 'संस्थापक · NesorX AI',
        bio: def.description,
        bioHi: 'NesorX AI के लिए स्मार्ट डिजिटल बिज़नेस कार्ड टेम्पलेट प्रीव्यू।',
        profileImage: '/assets/images/founder_studio_portrait_1797510421149.jpg',
        coverImage: '/assets/images/hero_nfc_metal_card_1797510420137.jpg',
      },
      business: {
        businessName: BRAND_CONTACT.companyName,
        businessNameHi: 'NesorX AI',
        businessLogo: '',
        tagline: BRAND_CONTACT.tagline,
        category: def.category === 'all' ? 'startup' : def.category,
        address: BRAND_CONTACT.location,
        addressHi: 'D-245 करमपुरा, नई दिल्ली, भारत',
        businessHours: 'Mon – Sat · 10:00 AM – 7:00 PM',
      },
      contact: {
        phone: BRAND_CONTACT.whatsappFormatted,
        whatsapp: `91${BRAND_CONTACT.whatsappRaw}`,
        email: BRAND_CONTACT.email,
        website: 'https://nesorx.ai',
      },
      socialLinks: [
        { id: 'ig', platform: 'instagram', label: 'Instagram', url: BRAND_CONTACT.instagramUrl, visible: true },
        { id: 'yt', platform: 'youtube', label: 'YouTube', url: BRAND_CONTACT.youtubeUrl, visible: true },
      ],
      sections: [
        {
          id: 's1',
          type: 'services',
          title: 'Core Offerings',
          titleHi: 'मुख्य सेवाएं',
          content: '3D Digital Business Cards · NFC Smart Cards · Printed & Metal Cards',
          contentHi: '3D डिजिटल बिज़नेस कार्ड · NFC स्मार्ट कार्ड · प्रिंटेड और मेटल कार्ड',
          visible: true,
        },
      ],
      theme: {
        backgroundColor: def.defaults.backgroundColor,
        surfaceColor: def.defaults.surfaceColor,
        textColor: def.defaults.textColor,
        accentColor: def.defaults.accentColor,
        borderRadius: 'lg',
        buttonStyle: 'solid',
        fontScale: 'standard',
      },
      version: 1,
      versions: [],
      createdAt: '',
      updatedAt: '',
    };
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="font-mono-data text-xs font-semibold uppercase tracking-widest text-[#4F46E5] dark:text-[#818CF8]">
              {CARD_TEMPLATES.length} Interactive Layouts
            </p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
              Digital Business Card Templates
            </h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Preview all {CARD_TEMPLATES.length} templates across Free, Pro, Business, and Premium tiers — complete with AI Agents, services, photo galleries, and Hindi support.
            </p>
          </div>
          <Link
            to="/card/nesorx-ai"
            className="rounded-xl bg-[#4F46E5] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#4338CA]"
          >
            Open Live NesorX Flagship Card
          </Link>
        </div>

        {/* Live Working Demo Cards */}
        {liveDemos.length > 0 && (
          <div className="mt-10">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                  Live Demo Cards
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  Open any card below to test saving contacts, sending a message, and chatting with its AI assistant.
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {liveDemos.map((demo) => (
                <Link
                  key={demo.id}
                  to={`/card/${demo.slug}`}
                  className="group flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-4 transition-colors hover:border-[#4F46E5] dark:border-white/10 dark:bg-[#141417]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {demo.profile.profileImage ? (
                      <img
                        src={demo.profile.profileImage}
                        alt={demo.profile.fullName}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 shrink-0 rounded-xl object-cover border border-current/10"
                      />
                    ) : (
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                        style={{ backgroundColor: demo.theme.accentColor }}
                      >
                        {demo.business.businessName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                        {demo.business.businessName}
                      </p>
                      <p className="truncate text-xs text-zinc-500">{demo.profile.fullName}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-zinc-200 pt-3 text-xs dark:border-white/10">
                    <span className="font-mono-data truncate text-zinc-500">/card/{demo.slug}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#4F46E5] dark:text-[#818CF8] shrink-0">
                      Open <ExternalLink className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="mt-8 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {TIER_FILTERS.map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTierFilter(tf.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  tierFilter === tf.id
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'border border-black/10 bg-white text-zinc-600 hover:text-zinc-900 dark:border-white/10 dark:bg-[#111524] dark:text-zinc-300'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    category === cat.id
                      ? 'bg-[#4F46E5] text-white'
                      : 'border border-black/10 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#111524] dark:text-zinc-300'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search templates…"
                aria-label="Search templates"
                className="h-10 w-full rounded-xl border border-black/10 bg-white pl-9 pr-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/10 dark:bg-[#111524]"
              />
            </div>
          </div>
        </div>

        {/* Template Cards Grid */}
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((tpl) => (
            <div
              key={tpl.id}
              className="flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-5 transition-transform duration-200 hover:-translate-y-1 dark:border-white/10 dark:bg-[#111524]"
            >
              <div>
                {/* Mini Visual Card Wireframe Preview */}
                <div
                  className="relative flex h-44 flex-col justify-between overflow-hidden rounded-xl border border-black/15 shadow-sm dark:border-white/15"
                  style={{
                    backgroundColor: tpl.defaults.backgroundColor,
                    color: tpl.defaults.textColor,
                    backgroundImage:
                      tpl.layoutMode === 'glass'
                        ? `radial-gradient(circle at 85% 15%, ${tpl.defaults.accentColor}30, transparent 55%)`
                        : tpl.layoutMode === 'monolith'
                          ? `radial-gradient(circle at 15% 0%, ${tpl.defaults.accentColor}22, transparent 50%)`
                          : undefined,
                  }}
                >
                  {/* Top Accent Hairline */}
                  <div
                    className="h-1 w-full shrink-0"
                    style={{
                      background:
                        tpl.id === 'luxury-gold'
                          ? 'linear-gradient(90deg, #B8860B, #F3D47C, #B8860B)'
                          : `linear-gradient(90deg, ${tpl.defaults.accentColor}, transparent 85%)`,
                    }}
                  />

                  <div className="flex flex-1 flex-col justify-between p-3.5">
                    {/* Layout-Specific Miniature Header */}
                    {tpl.layoutMode === 'executive' ? (
                      <div>
                        <div
                          className="-mx-3.5 -mt-3.5 mb-2 h-9 px-3.5 pt-2"
                          style={{
                            background: `linear-gradient(125deg, ${tpl.defaults.accentColor}48, ${tpl.defaults.surfaceColor})`,
                          }}
                        >
                          <span className="font-mono-data text-[9px] font-semibold uppercase tracking-wider opacity-80">
                            {tpl.category}
                          </span>
                        </div>
                        <div className="flex items-end gap-2.5 -mt-5">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[10px] font-extrabold text-white shadow"
                            style={{
                              backgroundColor: tpl.defaults.surfaceColor,
                              border: `1.5px solid ${tpl.defaults.accentColor}`,
                            }}
                          >
                            NX
                          </div>
                          <div className="min-w-0 pt-2">
                            <p className="truncate text-xs font-bold leading-tight">NesorX AI</p>
                            <p className="truncate text-[10px] opacity-70">Bhaskar · Bhopendra</p>
                          </div>
                        </div>
                      </div>
                    ) : tpl.layoutMode === 'split' ? (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            className="font-mono-data text-[9px] font-semibold uppercase tracking-wider"
                            style={{ color: tpl.defaults.accentColor }}
                          >
                            {tpl.layoutMode}
                          </span>
                          <p className="mt-0.5 truncate text-sm font-extrabold leading-tight">NesorX AI</p>
                          <p className="truncate text-[10px] opacity-70">Bhaskar &amp; Bhopendra</p>
                        </div>
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[11px] font-extrabold text-white"
                          style={{
                            background: `linear-gradient(135deg, ${tpl.defaults.accentColor}, ${tpl.defaults.surfaceColor})`,
                          }}
                        >
                          NX
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[10px] font-extrabold text-white"
                            style={{
                              backgroundColor: tpl.defaults.accentColor,
                            }}
                          >
                            NX
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold leading-tight">NesorX AI</p>
                            <p className="truncate text-[10px] opacity-70">{tpl.category}</p>
                          </div>
                        </div>
                        <span
                          className="font-mono-data shrink-0 text-[9px] font-semibold uppercase tracking-wider"
                          style={{ color: tpl.defaults.accentColor }}
                        >
                          {tpl.layoutMode}
                        </span>
                      </div>
                    )}

                    {/* Miniature Action / Contact Wireframe Rows */}
                    <div className="space-y-1.5 pt-2">
                      <div className={tpl.layoutMode === 'bento' || tpl.layoutMode === 'split' ? 'grid grid-cols-2 gap-1.5' : 'flex items-center gap-1.5'}>
                        <div
                          className="h-5 flex-1 rounded-md px-2 flex items-center text-[9px] font-semibold text-white"
                          style={{ backgroundColor: tpl.defaults.accentColor }}
                        >
                          Save Contact
                        </div>
                        <div
                          className="h-5 flex-1 rounded-md border border-current/15 px-2 flex items-center justify-between text-[9px] opacity-80"
                          style={{ backgroundColor: tpl.defaults.surfaceColor }}
                        >
                          <span>WhatsApp</span>
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        </div>
                      </div>
                      <div
                        className="flex h-4 items-center justify-between rounded-md border border-current/10 px-2 text-[9px] opacity-65"
                        style={{ backgroundColor: tpl.defaults.surfaceColor }}
                      >
                        <span className="truncate">nesorx.ai/card/nesorx-ai</span>
                        <span>NFC · QR</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-zinc-900 dark:text-white">{tpl.name}</h2>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${TIER_BADGE_CLASSES[tpl.requiredPlan]}`}
                  >
                    {tpl.requiredPlan}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {tpl.description}
                </p>
              </div>

              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTemplateId(tpl.id)}
                  className="inline-flex flex-1 min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-black/15 px-3 py-2 text-xs font-semibold hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-white/10"
                >
                  <Eye className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                  Live Preview
                </button>
                <Link
                  to={`/dashboard/cards/new?template=${tpl.id}`}
                  className="inline-flex flex-1 min-h-[40px] items-center justify-center rounded-xl bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4338CA]"
                >
                  Use Template
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Preview Modal */}
      <AnimatePresence>
        {previewTemplateId && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            onClick={() => setPreviewTemplateId(null)}
          >
            <motion.div
              variants={modalVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              className="my-8 w-full max-w-2xl rounded-2xl border border-white/15 bg-[#090B12] p-5 text-white"
            >
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm font-semibold">
                  Template Preview · {CARD_TEMPLATES.find((t) => t.id === previewTemplateId)?.name}
                </span>
                <button
                  type="button"
                  aria-label="Close preview"
                  onClick={() => setPreviewTemplateId(null)}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <DigitalCardRenderer card={makeDemoCardForTemplate(previewTemplateId)} />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </PageTransition>
  );
}
