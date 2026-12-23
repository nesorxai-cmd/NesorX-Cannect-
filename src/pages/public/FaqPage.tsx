import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { PageTransition } from '../../components/animations/PageTransition';

const ALL_FAQS = [
  {
    q: 'What is included in the Free Plan?',
    a: 'The Free plan includes a 60-day public digital card trial, basic profile, scannable QR code, and downloadable vCard contact file.',
  },
  {
    q: 'What are the Pro Plan limits?',
    a: 'Pro is ₹999/month and includes a dedicated digital card URL, 20 AI images per customer per month, and 10 AI videos per customer per month.',
  },
  {
    q: 'Are NFC, Printed, and Metal cards billed monthly?',
    a: 'No. Printed business cards, Smart NFC cards, and CNC Metal cards are one-time hardware purchases.',
  },
  {
    q: 'How are manual UPI payments verified?',
    a: 'After submitting your UPI transaction reference in the Customer Dashboard, an authorized NesorX AI administrator reviews the reference and activates your subscription or order.',
  },
  {
    q: 'Can I publish cards in Hindi as well as English?',
    a: 'Yes. The Card Studio supports English, Hindi (Devanagari), and bilingual toggle mode across all 30 templates.',
  },
];

export function FaqPage() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <p className="font-mono-data text-xs font-semibold uppercase tracking-widest text-[#4F46E5] dark:text-[#818CF8]">
          FAQ
        </p>
        <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          Frequently Asked Questions
        </h1>
        <div className="mt-8 divide-y divide-black/10 rounded-2xl border border-black/10 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#111524]">
          {ALL_FAQS.map((item, idx) => (
            <div key={item.q} className="p-5">
              <button
                type="button"
                aria-expanded={open === idx}
                onClick={() => setOpen(open === idx ? null : idx)}
                className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-zinc-900 dark:text-white"
              >
                <span>{item.q}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open === idx ? 'rotate-180 text-[#4F46E5] dark:text-[#818CF8]' : ''}`} />
              </button>
              {open === idx && (
                <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{item.a}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </PageTransition>
  );
}
