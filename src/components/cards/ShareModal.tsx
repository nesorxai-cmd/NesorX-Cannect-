import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Copy, Check, Mail, MessageCircle, Share2, QrCode } from 'lucide-react';
import { buildCanonicalCardUrl } from '../../utils/cardLogic';
import { modalVariants } from '../../animations/animationPresets';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  fullName: string;
  businessName: string;
  onOpenQr?: () => void;
  hideQrOption?: boolean;
  onTrack?: (event: string) => void;
}

export function ShareModal({
  open,
  onClose,
  slug,
  fullName,
  businessName,
  onOpenQr,
  hideQrOption = false,
  onTrack,
}: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const url = buildCanonicalCardUrl(slug);
  const shareText = `Connect with ${fullName} (${businessName}) on NESORX Connect Card: ${url}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onTrack?.('share');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `${fullName} — ${businessName}`, text: shareText, url });
        onTrack?.('share');
      } catch {
        // User cancelled share
      }
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-modal-title"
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
            <div className="flex items-center justify-between">
              <h2 id="share-modal-title" className="text-lg font-bold">
                Share Digital Card
              </h2>
              <button
                type="button"
                aria-label="Close share dialog"
                onClick={onClose}
                className="rounded-lg p-2 text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-xl border border-black/10 bg-zinc-50 p-2.5 dark:border-white/10 dark:bg-[#090B12]">
              <input
                type="text"
                readOnly
                value={url}
                aria-label="Canonical card URL"
                className="w-full min-w-0 bg-transparent font-mono-data text-xs text-zinc-700 outline-none dark:text-zinc-300"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#4F46E5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4338CA] whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrack?.('share')}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-black/10 px-3 py-2.5 text-sm font-medium hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-white/10"
              >
                <MessageCircle className="h-4 w-4 text-emerald-500" />
                WhatsApp
              </a>
              <a
                href={`mailto:?subject=${encodeURIComponent(`${fullName} — Digital Business Card`)}&body=${encodeURIComponent(shareText)}`}
                onClick={() => onTrack?.('share')}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-black/10 px-3 py-2.5 text-sm font-medium hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-white/10"
              >
                <Mail className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
                Email
              </a>
              {!hideQrOption && onOpenQr && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenQr();
                  }}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-black/10 px-3 py-2.5 text-sm font-medium hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-white/10"
                >
                  <QrCode className="h-4 w-4" />
                  Show QR Code
                </button>
              )}
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-black/10 px-3 py-2.5 text-sm font-medium hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-white/10"
                >
                  <Share2 className="h-4 w-4" />
                  Device Share
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
