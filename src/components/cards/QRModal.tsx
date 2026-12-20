import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Download, Copy, Printer, Check } from 'lucide-react';
import { buildCanonicalCardUrl, validateSlug } from '../../utils/cardLogic';
import { modalVariants } from '../../animations/animationPresets';

interface QRModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  title: string;
}

export function QRModal({ open, onClose, slug, title }: QRModalProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const canonicalUrl = buildCanonicalCardUrl(slug);
  const qrTrackingUrl = `${canonicalUrl}${canonicalUrl.includes('?') ? '&' : '?'}src=qr`;

  useEffect(() => {
    if (!open) return;
    const check = validateSlug(slug);
    if (!check.valid) {
      setError(check.reason || 'Invalid card URL slug.');
      setDataUrl('');
      return;
    }
    setError('');
    QRCode.toDataURL(qrTrackingUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0C0C0D', light: '#FFFFFF' },
    })
      .then(setDataUrl)
      .catch(() => setError('Failed to generate QR code.'));
  }, [open, slug, qrTrackingUrl]);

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
      // ignore clipboard restrictions
    }
  };

  const handleDownloadPng = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${slug}-nesorx-qr.png`;
    a.click();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
          onClick={onClose}
        >
          <motion.div
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-6 text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#151518] dark:text-white"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 id="qr-modal-title" className="text-lg font-bold">
                  Scannable Card QR
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{title}</p>
              </div>
              <button
                type="button"
                aria-label="Close QR modal"
                onClick={onClose}
                className="rounded-lg p-2 text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center">
              {error ? (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-500">
                  {error}
                </div>
              ) : (
                <div className="relative overflow-hidden rounded-2xl border border-black/10 bg-white p-4 shadow-sm">
                  {dataUrl ? (
                    <img
                      src={dataUrl}
                      alt={`QR Code linking to ${canonicalUrl}`}
                      className="h-56 w-56 object-contain"
                    />
                  ) : (
                    <div className="h-56 w-56 animate-pulse bg-zinc-200" />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-3 top-2 h-0.5 bg-[#FF4D00]/60 animate-nx-scanline"
                  />
                </div>
              )}

              <p className="mt-3 max-w-full truncate font-mono-data text-xs text-zinc-500 dark:text-zinc-400">
                {canonicalUrl}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-black/10 px-3 py-2 text-xs font-medium hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-white/10 whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy URL'}
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={!dataUrl}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#FF4D00] px-3 py-2 text-xs font-semibold text-white hover:bg-[#E04400] disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                PNG
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-black/10 px-3 py-2 text-xs font-medium hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-white/10 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
