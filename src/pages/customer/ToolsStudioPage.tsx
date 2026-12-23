import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Mail,
  QrCode,
  ScanLine,
  Sparkles,
  Upload,
  UserPlus,
} from 'lucide-react';
import { api } from '../../api/client';
import { useApp } from '../../contexts/AppContext';
import type { DigitalCard } from '../../types';
import { generateEmailSignatureHtml } from '../../utils/crmLogic';
import { generateVCardString } from '../../utils/cardLogic';
import { QRModal } from '../../components/cards/QRModal';
import { PageTransition } from '../../components/animations/PageTransition';

export function ToolsStudioPage({
  cards,
  onLeadSaved,
}: {
  cards: DigitalCard[];
  onLeadSaved?: () => void;
}) {
  const { notify } = useApp();
  const [tab, setTab] = useState<'signature' | 'scanner'>('signature');

  // Email Signature State
  const [selectedCardId, setSelectedCardId] = useState(cards[0]?.id || '');
  const [sigAccent, setSigAccent] = useState('#4F46E5');
  const [sigTheme, setSigTheme] = useState<'light' | 'dark'>('light');
  const [sigCta, setSigCta] = useState('View My Digital Card');
  const [showAvatar, setShowAvatar] = useState(true);
  const [showWhatsApp, setShowWhatsApp] = useState(true);
  const [showAddress, setShowAddress] = useState(true);
  const [copiedMode, setCopiedMode] = useState<'rich' | 'html' | null>(null);
  const [qrOpen, setQrOpen] = useState(false);

  // OCR Card Scanner State
  const fileRef = useRef<HTMLInputElement>(null);
  const [scanPreview, setScanPreview] = useState('');
  const [hintText, setHintText] = useState('');
  const [scanning, setScanning] = useState(false);
  const [savingLead, setSavingLead] = useState(false);
  const [scanEngine, setScanEngine] = useState<string>('');
  const [scanned, setScanned] = useState({
    name: '',
    company: '',
    jobTitle: '',
    phone: '',
    whatsapp: '',
    email: '',
    website: '',
    address: '',
  });

  useEffect(() => {
    if (!selectedCardId && cards.length > 0) setSelectedCardId(cards[0].id);
  }, [cards, selectedCardId]);

  const activeCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || cards[0] || null,
    [cards, selectedCardId],
  );

  const signatureHtml = useMemo(() => {
    if (!activeCard) return '';
    return generateEmailSignatureHtml(activeCard, {
      accentColor: sigAccent,
      theme: sigTheme,
      ctaText: sigCta,
      showAvatar,
      showWhatsApp,
      showAddress,
      showCardLink: true,
    });
  }, [activeCard, sigAccent, sigTheme, sigCta, showAvatar, showWhatsApp, showAddress]);

  const copyRichSignature = async () => {
    if (!signatureHtml) return;
    try {
      if (typeof ClipboardItem !== 'undefined') {
        const blobHtml = new Blob([signatureHtml], { type: 'text/html' });
        const blobText = new Blob([`${activeCard?.profile.fullName} | ${activeCard?.contact.phone} | ${activeCard?.contact.email}`], {
          type: 'text/plain',
        });
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': blobHtml, 'text/plain': blobText })]);
      } else {
        await navigator.clipboard.writeText(signatureHtml);
      }
      setCopiedMode('rich');
      notify('Signature copied! Paste directly into Gmail or Outlook.', 'success');
      setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      notify('Could not copy automatically. Use Copy HTML Source.', 'error');
    }
  };

  const copyRawHtml = async () => {
    if (!signatureHtml) return;
    try {
      await navigator.clipboard.writeText(signatureHtml);
      setCopiedMode('html');
      notify('HTML source code copied!', 'success');
      setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      notify('Copy failed.', 'error');
    }
  };

  const handleCardPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setScanPreview(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const handleRunOcr = async () => {
    if (!scanPreview && !hintText.trim()) {
      notify('Upload a business card photo or paste text first.', 'error');
      return;
    }
    setScanning(true);
    try {
      const res = await api.scanBusinessCard({
        imageDataUrl: scanPreview || undefined,
        hintText: hintText.trim() || undefined,
      });
      setScanned({
        name: res.scanned.name || '',
        company: res.scanned.company || '',
        jobTitle: res.scanned.jobTitle || '',
        phone: res.scanned.phone || '',
        whatsapp: res.scanned.whatsapp || '',
        email: res.scanned.email || '',
        website: res.scanned.website || '',
        address: res.scanned.address || '',
      });
      setScanEngine(res.scanned.engine);
      notify(
        res.scanned.engine === 'gemini_vision'
          ? 'AI extracted contact details! Review and save to CRM.'
          : 'Extracted available fields. Review and complete before saving.',
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Scan failed.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleSaveScannedLead = async () => {
    if (!scanned.name.trim() || !scanned.phone.trim()) {
      notify('Name and Phone number are required to save lead.', 'error');
      return;
    }
    setSavingLead(true);
    try {
      await api.createLead({
        ...scanned,
        source: 'ocr_scan',
        message: `Scanned business card${scanned.company ? ` (${scanned.company})` : ''}`,
      });
      notify('Contact saved to CRM Leads with auto-qualification & follow-up reminder!', 'success');
      onLeadSaved?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save lead.', 'error');
    } finally {
      setSavingLead(false);
    }
  };

  const handleDownloadScannedVcf = () => {
    if (!scanned.name.trim()) return;
    const dummyCard = {
      slug: scanned.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      profile: { fullName: scanned.name, jobTitle: scanned.jobTitle, bio: '' },
      business: { businessName: scanned.company, address: scanned.address, category: 'individual' },
      contact: { phone: scanned.phone, whatsapp: scanned.whatsapp || scanned.phone, email: scanned.email, website: scanned.website },
      socialLinks: [],
      sections: [],
    } as unknown as DigitalCard;
    const blob = new Blob([generateVCardString(dummyCard)], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dummyCard.slug || 'contact'}.vcf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PageTransition>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono-data text-xs font-semibold uppercase tracking-wider text-[#4F46E5] dark:text-[#818CF8]">
              Networking Toolkit
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-zinc-900 dark:text-white">
              Signature, QR Designer & OCR Scanner
            </h1>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Generate Gmail/Outlook email signatures, design branded QR codes, and scan paper cards straight into your CRM.
            </p>
          </div>
          {activeCard && (
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-black/15 px-3.5 py-2 text-xs font-semibold hover:border-[#4F46E5] dark:border-white/15"
            >
              <QrCode className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
              Open Custom QR Designer
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 rounded-xl border border-black/10 bg-white p-1.5 dark:border-white/10 dark:bg-[#111524]">
          <button
            type="button"
            onClick={() => setTab('signature')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'signature' ? 'bg-[#4F46E5] text-white' : 'text-zinc-600 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/5'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            Email Signature Generator
          </button>
          <button
            type="button"
            onClick={() => setTab('scanner')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'scanner' ? 'bg-[#4F46E5] text-white' : 'text-zinc-600 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/5'
            }`}
          >
            <ScanLine className="h-3.5 w-3.5" />
            AI Contact Scanner (OCR)
          </button>
        </div>

        {tab === 'signature' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
            <div className="space-y-4 rounded-2xl border border-black/10 bg-white p-5 text-xs dark:border-white/10 dark:bg-[#111524]">
              {cards.length === 0 ? (
                <p className="text-zinc-500">Create a digital business card first to generate an email signature.</p>
              ) : (
                <>
                  <div>
                    <label htmlFor="sig-card" className="block font-semibold">Select Digital Card</label>
                    <select
                      id="sig-card"
                      value={selectedCardId}
                      onChange={(e) => setSelectedCardId(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-xs dark:border-white/15 dark:bg-[#090B12]"
                    >
                      {cards.map((c) => (
                        <option key={c.id} value={c.id}>{c.profile.fullName} — {c.business.businessName}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="sig-cta" className="block font-semibold">Button Text</label>
                    <input
                      id="sig-cta"
                      type="text"
                      value={sigCta}
                      onChange={(e) => setSigCta(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="block font-semibold">Accent Color</span>
                      <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-black/15 px-2.5 py-1.5 dark:border-white/15">
                        <input
                          type="color"
                          value={sigAccent}
                          onChange={(e) => setSigAccent(e.target.value)}
                          className="h-6 w-6 cursor-pointer border-0 bg-transparent"
                        />
                        <span className="font-mono-data text-[11px]">{sigAccent}</span>
                      </div>
                    </div>
                    <div>
                      <span className="block font-semibold">Preview Theme</span>
                      <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl border border-black/15 p-1 dark:border-white/15">
                        {(['light', 'dark'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSigTheme(m)}
                            className={`rounded-lg py-1 font-semibold capitalize ${
                              sigTheme === m ? 'bg-[#4F46E5] text-white' : 'text-zinc-500'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-black/10 pt-3 dark:border-white/10">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={showAvatar} onChange={(e) => setShowAvatar(e.target.checked)} className="accent-[#4F46E5]" />
                      Include profile photo (when hosted URL)
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={showWhatsApp} onChange={(e) => setShowWhatsApp(e.target.checked)} className="accent-[#4F46E5]" />
                      Include WhatsApp button
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={showAddress} onChange={(e) => setShowAddress(e.target.checked)} className="accent-[#4F46E5]" />
                      Include office address
                    </label>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Live Gmail / Outlook Preview</h2>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={copyRichSignature}
                    disabled={!signatureHtml}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F46E5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-50"
                  >
                    {copiedMode === 'rich' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedMode === 'rich' ? 'Copied!' : 'Copy Signature'}
                  </button>
                  <button
                    type="button"
                    onClick={copyRawHtml}
                    disabled={!signatureHtml}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 px-3.5 py-2 text-xs font-semibold hover:border-[#4F46E5] disabled:opacity-50 dark:border-white/15"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    {copiedMode === 'html' ? 'Copied HTML' : 'Copy HTML'}
                  </button>
                </div>
              </div>

              <div className={`overflow-x-auto rounded-xl border border-dashed border-black/15 p-6 dark:border-white/15 ${sigTheme === 'dark' ? 'bg-zinc-950' : 'bg-zinc-50'}`}>
                {signatureHtml ? (
                  <div dangerouslySetInnerHTML={{ __html: signatureHtml }} />
                ) : (
                  <p className="text-xs text-zinc-500">No card selected yet.</p>
                )}
              </div>

              <p className="text-[11px] text-zinc-500">
                Tip: Click <strong>Copy Signature</strong>, open Gmail Settings → Signature → Paste (Ctrl+V / Cmd+V), and Save Changes.
              </p>
            </div>
          </div>
        )}

        {tab === 'scanner' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Upload Paper Business Card Photo
              </h2>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleCardPhoto}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex min-h-[160px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-black/15 bg-zinc-50 p-6 text-center text-xs hover:border-[#4F46E5] dark:border-white/15 dark:bg-white/[0.02]"
              >
                {scanPreview ? (
                  <img src={scanPreview} alt="Scanned card preview" className="max-h-40 rounded-xl object-contain" />
                ) : (
                  <>
                    <Upload className="h-7 w-7 text-[#4F46E5] dark:text-[#818CF8]" />
                    <span className="font-semibold text-zinc-900 dark:text-white">
                      Tap to upload or snap a business card photo
                    </span>
                    <span className="text-zinc-500">AI extracts Name, Company, Phone, Email, Website & Address</span>
                  </>
                )}
              </button>

              <div>
                <label htmlFor="ocr-hint" className="block text-xs font-semibold">
                  Or paste raw card text (optional fallback)
                </label>
                <textarea
                  id="ocr-hint"
                  rows={3}
                  placeholder="e.g. Rohan Mehta, Director, Apex Infra, +91 98111 22334, rohan@apexinfra.in"
                  value={hintText}
                  onChange={(e) => setHintText(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-black/15 bg-transparent p-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>

              <button
                type="button"
                onClick={handleRunOcr}
                disabled={scanning}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {scanning ? 'Scanning with AI Vision...' : 'Extract Contact with AI'}
              </button>
            </div>

            <div className="space-y-3 rounded-2xl border border-black/10 bg-white p-5 text-xs dark:border-white/10 dark:bg-[#111524]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Extracted Contact Details</h2>
                {scanEngine && (
                  <span className="rounded bg-[#4F46E5]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#4F46E5] dark:text-[#818CF8]">
                    {scanEngine === 'gemini_vision' ? 'AI Vision' : 'Smart Parse'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(
                  [
                    { key: 'name', label: 'Full Name *' },
                    { key: 'jobTitle', label: 'Job Title / Role' },
                    { key: 'company', label: 'Company' },
                    { key: 'phone', label: 'Phone *' },
                    { key: 'whatsapp', label: 'WhatsApp' },
                    { key: 'email', label: 'Email' },
                    { key: 'website', label: 'Website' },
                    { key: 'address', label: 'Address / City' },
                  ] as const
                ).map((f) => (
                  <div key={f.key}>
                    <label className="block font-medium text-zinc-500">{f.label}</label>
                    <input
                      type="text"
                      value={scanned[f.key]}
                      onChange={(e) => setScanned((p) => ({ ...p, [f.key]: e.target.value }))}
                      className="mt-1 h-9 w-full rounded-lg border border-black/15 bg-transparent px-2.5 outline-none focus:border-[#4F46E5] dark:border-white/15"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleSaveScannedLead}
                  disabled={savingLead}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <UserPlus className="h-4 w-4" />
                  {savingLead ? 'Saving...' : 'Save to CRM Leads'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadScannedVcf}
                  disabled={!scanned.name.trim()}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-black/15 px-3 py-2 font-semibold hover:border-[#4F46E5] disabled:opacity-50 dark:border-white/15"
                >
                  <Download className="h-4 w-4" />
                  Download vCard (.vcf)
                </button>
              </div>
            </div>
          </div>
        )}

        {activeCard && (
          <QRModal
            open={qrOpen}
            onClose={() => setQrOpen(false)}
            slug={activeCard.slug}
            title={activeCard.title}
          />
        )}
      </div>
    </PageTransition>
  );
}
