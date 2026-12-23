import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Copy, Wifi, X } from 'lucide-react';
import { buildCanonicalCardUrl } from '../../utils/cardLogic';
import { modalVariants } from '../../animations/animationPresets';

interface NfcSetupModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  title: string;
}

export function NfcSetupModal({ open, onClose, slug, title }: NfcSetupModalProps) {
  const [copied, setCopied] = useState(false);
  const canonicalUrl = buildCanonicalCardUrl(slug);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="nfc-modal-title"
          onClick={onClose}
        >
          <motion.div
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#111524] dark:text-white"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#4F46E5]/10 text-[#4F46E5] dark:text-[#818CF8]">
                  <Wifi className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2 id="nfc-modal-title" className="text-base font-bold truncate">
                    NFC Card Setup
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">{title}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close NFC setup dialog"
                onClick={onClose}
                className="rounded-lg p-2 text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  Canonical NFC URL
                </p>
                <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-black/10 bg-zinc-50 p-2.5 dark:border-white/10 dark:bg-[#090B12]">
                  <code className="flex-1 min-w-0 truncate font-mono-data text-xs text-zinc-700 dark:text-zinc-200">
                    {canonicalUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-[#4F46E5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4338CA]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-black/10 bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300">
                <p className="font-semibold text-zinc-900 dark:text-white">How to write your NFC card</p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                  <li>Copy the canonical URL above (works on any NTAG215 / NTAG216 card).</li>
                  <li>Open an NFC writer app on your phone (e.g. NFC Tools).</li>
                  <li>Choose Write → Add a record → URL / URI and paste this link.</li>
                  <li>Tap your blank NFC card to the back of your phone to save it.</li>
                </ol>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
