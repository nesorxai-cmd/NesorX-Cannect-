import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Download, Copy, Printer, Check, Palette, FileCode2 } from 'lucide-react';
import { buildCanonicalCardUrl, validateSlug } from '../../utils/cardLogic';
import { modalVariants } from '../../animations/animationPresets';

interface QRModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  title: string;
}

const PRESETS = [
  { name: 'Classic', fg: '#0C0C0D', bg: '#FFFFFF', frame: '#4F46E5' },
  { name: 'NesorX', fg: '#4F46E5', bg: '#0C0C0D', frame: '#4F46E5' },
  { name: 'Royal', fg: '#1E1B4B', bg: '#EEF2FF', frame: '#4F46E5' },
  { name: 'Emerald', fg: '#064E3B', bg: '#ECFDF5', frame: '#10B981' },
  { name: 'Gold', fg: '#D4AF37', bg: '#11100E', frame: '#D4AF37' },
];

export function QRModal({ open, onClose, slug, title }: QRModalProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // Custom QR Designer Controls
  const [showDesigner, setShowDesigner] = useState(true);
  const [fgColor, setFgColor] = useState('#0C0C0D');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [frameColor, setFrameColor] = useState('#4F46E5');
  const [frameLabel, setFrameLabel] = useState('SCAN TO CONNECT');
  const [ecLevel, setEcLevel] = useState<'M' | 'Q' | 'H'>('M');
  const [qrSize, setQrSize] = useState<512 | 1024>(512);

  const canonicalUrl = buildCanonicalCardUrl(slug);
  const qrTrackingUrl = `${canonicalUrl}${canonicalUrl.includes('?') ? '&' : '?'}src=qr`;

  useEffect(() => {
    if (!open) return;
    const check = validateSlug(slug);
    if (!check.valid) {
      setError(check.reason || 'Invalid card URL slug.');
      setDataUrl('');
      setSvgMarkup('');
      return;
    }
    setError('');
    const opts = {
      width: qrSize,
      margin: 2,
      errorCorrectionLevel: ecLevel,
      color: { dark: fgColor, light: bgColor },
    };
    Promise.all([
      QRCode.toDataURL(qrTrackingUrl, opts),
      QRCode.toString(qrTrackingUrl, { type: 'svg', margin: 2, errorCorrectionLevel: ecLevel, color: { dark: fgColor, light: bgColor } }),
    ])
      .then(([png, svg]) => {
        setDataUrl(png);
        setSvgMarkup(svg);
      })
      .catch(() => setError('Failed to generate QR code.'));
  }, [open, slug, qrTrackingUrl, fgColor, bgColor, ecLevel, qrSize]);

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

  const handleDownloadPng = async () => {
    if (!dataUrl) return;
    // Render framed PNG with label onto canvas for print-ready output
    if (frameLabel.trim()) {
      const img = new Image();
      img.onload = () => {
        const pad = 40;
        const footerH = 72;
        const canvas = document.createElement('canvas');
        canvas.width = qrSize + pad * 2;
        canvas.height = qrSize + pad * 2 + footerH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = frameColor;
        ctx.lineWidth = 10;
        ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
        ctx.drawImage(img, pad, pad, qrSize, qrSize);
        ctx.fillStyle = frameColor;
        ctx.fillRect(pad, qrSize + pad + 8, qrSize, 48);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `bold ${qrSize >= 1024 ? 30 : 22}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(frameLabel.trim().toUpperCase().slice(0, 28), canvas.width / 2, qrSize + pad + 32);
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${slug}-custom-qr.png`;
        a.click();
      };
      img.src = dataUrl;
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${slug}-custom-qr.png`;
    a.click();
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-custom-qr.svg`;
    a.click();
    URL.revokeObjectURL(url);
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
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-black/10 bg-white p-6 text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#111524] dark:text-white"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 id="qr-modal-title" className="text-lg font-bold">
                  Custom QR Designer
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{title}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDesigner((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-black/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-white/10"
                >
                  <Palette className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                  {showDesigner ? 'Hide Style' : 'Customize'}
                </button>
                <button
                  type="button"
                  aria-label="Close QR modal"
                  onClick={onClose}
                  className="rounded-lg p-2 text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className={`mt-5 grid gap-6 ${showDesigner ? 'md:grid-cols-[240px_1fr]' : 'grid-cols-1'}`}>
              {/* Live Framed Preview */}
              <div className="flex flex-col items-center">
                {error ? (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-500">
                    {error}
                  </div>
                ) : (
                  <div
                    className="relative overflow-hidden rounded-2xl border-2 p-3 shadow-sm"
                    style={{ backgroundColor: bgColor, borderColor: frameColor }}
                  >
                    {dataUrl ? (
                      <img
                        src={dataUrl}
                        alt={`QR Code linking to ${canonicalUrl}`}
                        className="h-48 w-48 object-contain"
                      />
                    ) : (
                      <div className="h-48 w-48 animate-pulse bg-zinc-200" />
                    )}
                    {frameLabel.trim() && (
                      <div
                        className="mt-2 rounded-lg py-1.5 text-center text-[11px] font-bold tracking-wider text-white"
                        style={{ backgroundColor: frameColor }}
                      >
                        {frameLabel.trim().toUpperCase().slice(0, 28)}
                      </div>
                    )}
                  </div>
                )}
                <p className="mt-2.5 max-w-full truncate font-mono-data text-[11px] text-zinc-500 dark:text-zinc-400">
                  {canonicalUrl}
                </p>
              </div>

              {/* Custom Designer Controls */}
              {showDesigner && (
                <div className="space-y-4 text-xs">
                  <div>
                    <p className="font-semibold text-zinc-600 dark:text-zinc-300">Theme Presets</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {PRESETS.map((p) => (
                        <button
                          key={p.name}
                          type="button"
                          onClick={() => {
                            setFgColor(p.fg);
                            setBgColor(p.bg);
                            setFrameColor(p.frame);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-black/10 px-2.5 py-1.5 font-medium hover:border-[#4F46E5] dark:border-white/15"
                        >
                          <span
                            className="h-3 w-3 rounded-full border border-black/15"
                            style={{ backgroundColor: p.fg }}
                          />
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <label className="block">
                      <span className="font-medium text-zinc-500">QR Dots</span>
                      <div className="mt-1 flex items-center gap-1.5 rounded-lg border border-black/15 px-2 py-1 dark:border-white/15">
                        <input
                          type="color"
                          value={fgColor}
                          onChange={(e) => setFgColor(e.target.value)}
                          className="h-5 w-5 cursor-pointer border-0 bg-transparent"
                        />
                        <span className="font-mono-data text-[10px]">{fgColor}</span>
                      </div>
                    </label>
                    <label className="block">
                      <span className="font-medium text-zinc-500">Background</span>
                      <div className="mt-1 flex items-center gap-1.5 rounded-lg border border-black/15 px-2 py-1 dark:border-white/15">
                        <input
                          type="color"
                          value={bgColor}
                          onChange={(e) => setBgColor(e.target.value)}
                          className="h-5 w-5 cursor-pointer border-0 bg-transparent"
                        />
                        <span className="font-mono-data text-[10px]">{bgColor}</span>
                      </div>
                    </label>
                    <label className="block">
                      <span className="font-medium text-zinc-500">Frame</span>
                      <div className="mt-1 flex items-center gap-1.5 rounded-lg border border-black/15 px-2 py-1 dark:border-white/15">
                        <input
                          type="color"
                          value={frameColor}
                          onChange={(e) => setFrameColor(e.target.value)}
                          className="h-5 w-5 cursor-pointer border-0 bg-transparent"
                        />
                        <span className="font-mono-data text-[10px]">{frameColor}</span>
                      </div>
                    </label>
                  </div>

                  <div>
                    <label htmlFor="qr-frame-label" className="block font-medium text-zinc-500">
                      Frame Caption (blank for borderless)
                    </label>
                    <input
                      id="qr-frame-label"
                      type="text"
                      maxLength={28}
                      value={frameLabel}
                      onChange={(e) => setFrameLabel(e.target.value)}
                      placeholder="SCAN TO CONNECT"
                      className="mt-1 h-9 w-full rounded-lg border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="font-medium text-zinc-500">Error Correction</span>
                      <select
                        value={ecLevel}
                        onChange={(e) => setEcLevel(e.target.value as 'M' | 'Q' | 'H')}
                        className="mt-1 h-9 w-full rounded-lg border border-black/15 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#090B12]"
                      >
                        <option value="M">Standard (M · 15%)</option>
                        <option value="Q">Print Safe (Q · 25%)</option>
                        <option value="H">Engraving / Logo (H · 30%)</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-medium text-zinc-500">Export Resolution</span>
                      <select
                        value={qrSize}
                        onChange={(e) => setQrSize(Number(e.target.value) as 512 | 1024)}
                        className="mt-1 h-9 w-full rounded-lg border border-black/15 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#090B12]"
                      >
                        <option value={512}>512px (Web / WhatsApp)</option>
                        <option value={1024}>1024px (HD Print / Stand)</option>
                      </select>
                    </label>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                PNG
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                disabled={!svgMarkup}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-black/10 px-3 py-2 text-xs font-medium hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-white/10 disabled:opacity-50 whitespace-nowrap"
              >
                <FileCode2 className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                SVG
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
