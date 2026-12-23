import { Link } from 'react-router-dom';
import { CreditCard, QrCode, Smartphone, Layers, Sparkles, ArrowRight } from 'lucide-react';
import { PageTransition } from '../../components/animations/PageTransition';
import { ScrollReveal } from '../../components/animations/ScrollReveal';

const SERVICES = [
  {
    icon: Layers,
    title: '01. 3D Interactive Digital Business Cards',
    desc: 'Custom /card/:slug identity pages with 30 responsive templates, Hindi & English rendering, Save Contact vCard downloads, and real-time updates.',
    tag: 'Included in Digital Plans',
  },
  {
    icon: QrCode,
    title: '02. High-Contrast Dynamic QR System',
    desc: 'Generate scannable PNG QR codes anchored strictly to your canonical URL so printed packaging, standees, and cards never break when you update details.',
    tag: 'Included in All Plans',
  },
  {
    icon: Smartphone,
    title: '03. Smart NFC Business Cards',
    desc: 'Matte obsidian PVC NFC cards pre-paired with your canonical profile URL and QR fallback. Compatible with modern iOS and Android devices.',
    tag: 'One-Time Hardware Purchase',
  },
  {
    icon: CreditCard,
    title: '04. Printed & CNC Metal Cards',
    desc: '400gsm velvet-matte printed business cards and laser-engraved stainless steel metal editions built for executive impressions.',
    tag: 'One-Time Hardware Purchase',
  },
  {
    icon: Sparkles,
    title: '05. AI Studio Media Quotas (Pro & Above)',
    desc: 'Pro plan includes 20 AI images and 10 AI videos per customer per month; Business and Premium offer configurable limits.',
    tag: 'Pro ₹999/mo & Higher',
  },
];

export function ServicesPage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono-data text-xs font-semibold uppercase tracking-widest text-[#4F46E5] dark:text-[#818CF8]">
            Services
          </p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
            Digital Identity Software & Precision NFC Hardware
          </h1>
          <p className="mt-3 text-base text-zinc-600 dark:text-zinc-400">
            Everything NesorX AI delivers to unify how your clients save your contact, verify your business, and reach you on WhatsApp.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          {SERVICES.map((svc, idx) => {
            const Icon = svc.icon;
            return (
              <ScrollReveal key={svc.title} delay={idx * 0.06}>
                <div className="flex h-full flex-col justify-between rounded-2xl border border-black/10 bg-white p-7 transition-transform hover:-translate-y-1 dark:border-white/10 dark:bg-[#111524]">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#4F46E5]/10 text-[#4F46E5] dark:text-[#818CF8]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="font-mono-data text-[11px] text-zinc-500 dark:text-zinc-400">
                        {svc.tag}
                      </span>
                    </div>
                    <h2 className="mt-5 text-xl font-bold text-zinc-900 dark:text-white">{svc.title}</h2>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {svc.desc}
                    </p>
                  </div>
                  <div className="mt-6">
                    <Link
                      to={idx === 2 || idx === 3 ? '/nfc-products' : '/pricing'}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline"
                    >
                      <span>{idx === 2 || idx === 3 ? 'Explore Smart NFC Products' : 'View Pricing & Ordering'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </ScrollReveal>
            );
          })}
        </div>
      </div>
    </PageTransition>
  );
}
