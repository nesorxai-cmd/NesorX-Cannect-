import { Link } from 'react-router-dom';
import { MapPin, Mail, Phone, Instagram, Youtube } from 'lucide-react';
import { BRAND_CONTACT } from '../../constants/plans';
import { PageTransition } from '../../components/animations/PageTransition';

export function AboutPage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="font-mono-data text-xs font-semibold uppercase tracking-widest text-[#4F46E5] dark:text-[#818CF8]">
              About {BRAND_CONTACT.companyName}
            </p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
              Reinventing Business Identity From New Delhi
            </h1>
            <p className="mt-4 text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
              Founded by {BRAND_CONTACT.founders}, {BRAND_CONTACT.companyName} builds NESORX Connect Card so Indian entrepreneurs, consultants, storefronts, and enterprises can replace disposable paper cards with a living, bilingual digital identity paired with NFC and metal hardware.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
                <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Mission</h2>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Make every professional handshake result in a saved contact, verified business location, and instant WhatsApp channel.
                </p>
              </div>
              <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
                <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Vision</h2>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Combine clean 3D product design, bilingual Hindi/English accessibility, and transparent subscription billing.
                </p>
              </div>
            </div>

            <div className="mt-8 space-y-2.5 rounded-2xl border border-black/10 bg-white p-6 text-sm dark:border-white/10 dark:bg-[#111524]">
              <p className="font-semibold text-zinc-900 dark:text-white">
                {BRAND_CONTACT.companyName} · {BRAND_CONTACT.founders}
              </p>
              <p className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
                <MapPin className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
                {BRAND_CONTACT.location}
              </p>
              <p className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
                <Mail className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
                {BRAND_CONTACT.email}
              </p>
              <p className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
                <Phone className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
                {BRAND_CONTACT.whatsappFormatted}
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href={BRAND_CONTACT.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline"
                >
                  <Instagram className="h-3.5 w-3.5" />@{BRAND_CONTACT.instagramHandle}
                </a>
                <a
                  href={BRAND_CONTACT.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline"
                >
                  <Youtube className="h-3.5 w-3.5" />@{BRAND_CONTACT.youtubeHandle}
                </a>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <img
              src="/assets/images/founder_studio_portrait_1797510421149.jpg"
              alt="NesorX AI Studio Portrait"
              referrerPolicy="no-referrer"
              className="aspect-square w-full rounded-3xl border border-black/10 object-cover dark:border-white/10"
            />
            <div className="mt-4 text-center">
              <Link to="/card/nesorx-ai" className="text-sm font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline">
                Open NesorX AI Official Digital Card →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
