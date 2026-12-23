import { useEffect, useState } from 'react';
import {
  Phone,
  MessageCircle,
  Mail,
  Globe,
  MapPin,
  Download,
  Share2,
  ExternalLink,
  Clock,
  Instagram,
  Youtube,
  Linkedin,
  Facebook,
  Send,
  ShieldAlert,
  ShieldCheck,
  ArrowUpRight,
  Sparkles,
  Briefcase,
  Images,
  X,
  ChevronLeft,
  ChevronRight,
  BadgeCheck,
  Calendar,
  IndianRupee,
  LayoutGrid,
  PhoneCall,
  CheckCircle2,
  Star,
  UtensilsCrossed,
  BookOpen,
  ShoppingBag,
  Copy,
  Check,
} from 'lucide-react';
import { api } from '../../api/client';
import { saveCardMessageToCloud } from '../../services/firestoreSync';
import { CARD_TEMPLATES } from '../../constants/plans';
import type { DigitalCard, SocialPlatform } from '../../types';
import {
  formatSafeExternalUrl,
  formatSafePaymentUrl,
  generateVCardString,
  isValidUpiId,
  validatePaymentUrl,
  validateSafeUrl,
} from '../../utils/cardLogic';
import { ShareModal } from './ShareModal';
import { PersonalCardSection } from './PersonalCardSection';
import { CardMessageBox } from './CardMessageBox';
import { AssistantFab } from '../ui/AssistantFab';
import type { AssistantMessage } from '../ui/AssistantWidget';

interface DigitalCardRendererProps {
  card: DigitalCard;
  previewMode?: 'desktop' | 'mobile';
  showControls?: boolean;
  onTrack?: (event: string) => void;
  isPreview?: boolean;
  isStudioPreview?: boolean;
}

function SocialIcon({ platform }: { platform: SocialPlatform }) {
  switch (platform) {
    case 'instagram':
      return <Instagram className="h-4 w-4" />;
    case 'youtube':
      return <Youtube className="h-4 w-4" />;
    case 'linkedin':
      return <Linkedin className="h-4 w-4" />;
    case 'facebook':
      return <Facebook className="h-4 w-4" />;
    case 'telegram':
      return <Send className="h-4 w-4" />;
    default:
      return <ExternalLink className="h-4 w-4" />;
  }
}

export function DigitalCardRenderer({
  card,
  previewMode = 'desktop',
  showControls = true,
  onTrack,
  isPreview = false,
  isStudioPreview = false,
}: DigitalCardRendererProps) {
  const [displayLang, setDisplayLang] = useState<'en' | 'hi'>(
    card.language === 'hi' ? 'hi' : 'en',
  );
  const [shareOpen, setShareOpen] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [callbackOpen, setCallbackOpen] = useState(false);
  const [cbName, setCbName] = useState('');
  const [cbPhone, setCbPhone] = useState('');
  const [cbNote, setCbNote] = useState('');
  const [cbSending, setCbSending] = useState(false);
  const [cbDone, setCbDone] = useState(false);
  const [cbError, setCbError] = useState('');
  const [upiCopied, setUpiCopied] = useState(false);

  const visibleServices = (card.services || []).filter((s) => s.visible && s.title.trim());
  const visibleGallery = (card.gallery || []).filter((g) => g.visible && g.imageUrl);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight' && visibleGallery.length > 1) {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % visibleGallery.length));
      }
      if (e.key === 'ArrowLeft' && visibleGallery.length > 1) {
        setLightboxIdx((prev) =>
          prev === null ? null : (prev - 1 + visibleGallery.length) % visibleGallery.length,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIdx, visibleGallery.length]);

  const templateDef =
    CARD_TEMPLATES.find((t) => t.id === card.templateId) || CARD_TEMPLATES[0];
  const layout = templateDef.layoutMode;

  const isHindi = displayLang === 'hi';
  const fullName = (isHindi && card.profile.fullNameHi) || card.profile.fullName;
  const jobTitle = (isHindi && card.profile.jobTitleHi) || card.profile.jobTitle;
  const bio = (isHindi && card.profile.bioHi) || card.profile.bio;
  const businessName =
    (isHindi && card.business.businessNameHi) || card.business.businessName;
  const address = (isHindi && card.business.addressHi) || card.business.address;

  const radiusClass = {
    sm: 'rounded-2xl',
    md: 'rounded-2xl',
    lg: 'rounded-3xl',
    xl: 'rounded-[2rem]',
  }[card.theme.borderRadius || 'lg'];

  const titleScaleClass = {
    compact: 'text-lg sm:text-xl',
    standard: 'text-xl sm:text-[1.45rem]',
    editorial: 'text-2xl sm:text-[1.7rem]',
  }[card.theme.fontScale || 'standard'];

  const bodyScaleClass = {
    compact: 'text-[13px]',
    standard: 'text-sm',
    editorial: 'text-[15px]',
  }[card.theme.fontScale || 'standard'];

  const handleDownloadVCard = () => {
    const vcf = generateVCardString(card);
    const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${card.slug || 'contact'}.vcf`;
    a.click();
    URL.revokeObjectURL(url);
    onTrack?.('contact_save');
  };

  const whatsappDigits = (card.contact.whatsapp || card.contact.phone || '').replace(/[^\d]/g, '');
  const whatsappUrl = whatsappDigits
    ? `https://wa.me/${whatsappDigits.length === 10 ? `91${whatsappDigits}` : whatsappDigits}`
    : '';

  const buttonSurfaceStyle =
    card.theme.buttonStyle === 'outline'
      ? {
          borderColor: card.theme.accentColor,
          color: card.theme.textColor,
          backgroundColor: 'transparent',
        }
      : card.theme.buttonStyle === 'glass'
        ? {
            backgroundColor: 'rgba(255,255,255,0.1)',
            borderColor: 'rgba(255,255,255,0.22)',
            color: card.theme.textColor,
            backdropFilter: 'blur(10px)',
          }
        : {
            backgroundColor: card.theme.accentColor,
            color: '#FFFFFF',
            borderColor: card.theme.accentColor,
          };

  const AvatarBlock = ({ size = 'md' }: { size?: 'md' | 'lg' }) => {
    const dims = size === 'lg' ? 'h-20 w-20 sm:h-24 sm:w-24' : 'h-[72px] w-[72px] sm:h-20 sm:w-20';
    return card.profile.profileImage ? (
      <img
        src={card.profile.profileImage}
        alt={fullName}
        referrerPolicy="no-referrer"
        className={`${dims} shrink-0 rounded-2xl object-cover`}
        style={{
          border: `2px solid ${card.theme.accentColor}`,
        }}
      />
    ) : (
      <div
        className={`flex ${dims} shrink-0 items-center justify-center rounded-2xl text-xl sm:text-2xl font-bold text-white`}
        style={{
          background: `linear-gradient(135deg, ${card.theme.accentColor}, ${card.theme.surfaceColor})`,
        }}
      >
        {(fullName || 'NX').slice(0, 2).toUpperCase()}
      </div>
    );
  };

  const BrandLogoBadge = () =>
    card.business.businessLogo ? (
      <img
        src={card.business.businessLogo}
        alt={`${businessName} logo`}
        referrerPolicy="no-referrer"
        className="h-6 w-6 rounded-md object-cover border border-current/15 shrink-0"
      />
    ) : null;

  const isGold =
    card.templateId === 'luxury-gold' ||
    card.templateId === 'obsidian-vip' ||
    card.templateId === 'rose-gold-atelier';
  const isGlass = layout === 'glass';
  const agent = card.agentConfig;
  const ownerPlan = card.ownerPlan;
  const isVip = ownerPlan === 'premium';
  const hideBranding = ownerPlan === 'business' || ownerPlan === 'premium';
  const agentEnabled = agent?.enabled !== false;
  const canSendMessages = !isPreview && card.status === 'published' && Boolean(card.slug);
  const canUseCardAi = canSendMessages && agentEnabled;
  const showLeadCapture =
    Boolean(agent?.leadCaptureEnabled || agent?.goal === 'lead_capture') && agentEnabled;
  const safeBookingUrl = (() => {
    const raw = card.contact.bookingUrl || agent?.bookingUrl;
    return raw && validateSafeUrl(raw) ? formatSafeExternalUrl(raw) : '';
  })();
  const safeGoogleReviewUrl =
    card.contact.googleReviewUrl && validateSafeUrl(card.contact.googleReviewUrl)
      ? formatSafeExternalUrl(card.contact.googleReviewUrl)
      : '';
  const safeUpiId =
    card.contact.upiId && isValidUpiId(card.contact.upiId) ? card.contact.upiId.trim() : '';
  const safePaytmHref = formatSafePaymentUrl(
    card.contact.paytmLink,
    safeUpiId,
    businessName || fullName,
  );
  const safeMapsUrl =
    card.contact.googleMapsUrl && validateSafeUrl(card.contact.googleMapsUrl)
      ? formatSafeExternalUrl(card.contact.googleMapsUrl)
      : '';
  const safeStoreUrl =
    card.contact.storeUrl && validateSafeUrl(card.contact.storeUrl)
      ? formatSafeExternalUrl(card.contact.storeUrl)
      : '';
  const safeCatalogueUrl =
    card.contact.catalogueUrl && validateSafeUrl(card.contact.catalogueUrl)
      ? formatSafeExternalUrl(card.contact.catalogueUrl)
      : '';
  const safeMenuUrl =
    card.contact.menuUrl && validateSafeUrl(card.contact.menuUrl)
      ? formatSafeExternalUrl(card.contact.menuUrl)
      : '';

  const handleCopyUpi = () => {
    if (!safeUpiId) return;
    navigator.clipboard?.writeText(safeUpiId).catch(() => {});
    setUpiCopied(true);
    window.setTimeout(() => setUpiCopied(false), 2000);
    onTrack?.('website_click');
  };

  const handleCardAssistantMessage = async (
    message: string,
    history: AssistantMessage[],
  ): Promise<string> => {
    const res = await api.askCardAssistant(
      card.slug,
      message,
      history.map((m) => ({ role: m.role, text: m.content })),
    );
    if (res.messageSent && res.savedMessage) {
      // Back up AI-captured message to Cloud Firestore so it survives website updates
      void saveCardMessageToCloud(res.savedMessage.cardId, {
        id: res.savedMessage.id,
        cardSlug: res.savedMessage.cardSlug,
        cardTitle: res.savedMessage.cardTitle,
        senderName: res.savedMessage.senderName,
        senderPhone: res.savedMessage.senderPhone,
        senderEmail: res.savedMessage.senderEmail,
        message: res.savedMessage.message,
      }).catch(() => {});
      return `${res.reply}\n\n${isHindi ? '✓ आपका संदेश डैशबोर्ड पर भेज दिया गया है।' : '✓ Message delivered to dashboard.'}`;
    }
    return res.reply;
  };

  const handleCallbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCbError('');
    if (!cbName.trim() || !cbPhone.trim()) {
      setCbError(isHindi ? 'नाम और मोबाइल नंबर आवश्यक हैं।' : 'Name and phone number are required.');
      return;
    }
    if (!canSendMessages) {
      setCbDone(true);
      return;
    }
    setCbSending(true);
    try {
      const payload = {
        senderName: cbName.trim(),
        senderPhone: cbPhone.trim(),
        message: cbNote.trim()
          ? `[Callback Request via AI Agent] ${cbNote.trim()}`
          : `[Callback Request via AI Agent] Please call me back at ${cbPhone.trim()}.`,
      };
      let messageId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      let delivered = false;
      try {
        const res = await api.sendCardMessage(card.slug, payload);
        if (res.id) messageId = res.id;
        delivered = true;
      } catch (serverErr) {
        if (!card.id) throw serverErr;
      }
      if (card.id) {
        await saveCardMessageToCloud(card.id, {
          id: messageId,
          cardSlug: card.slug,
          cardTitle: card.title || businessName || fullName,
          ...payload,
        });
        delivered = true;
      }
      if (!delivered) {
        throw new Error('Could not send request. Please try again.');
      }
      setCbDone(true);
      setCbName('');
      setCbPhone('');
      setCbNote('');
    } catch (err) {
      setCbError(err instanceof Error ? err.message : 'Could not send request. Please try again.');
    } finally {
      setCbSending(false);
    }
  };

  const customAgentName = agent?.agentName?.trim();
  const agentTitle = customAgentName
    ? customAgentName
    : isHindi
      ? `${businessName || fullName} असिस्टेंट`
      : `Ask about ${businessName || fullName}`;
  const agentGoalSubtitle = (() => {
    switch (agent?.goal) {
      case 'sales':
        return isHindi ? 'बिक्री और ऑफ़र गाइड' : 'Sales & packages advisor';
      case 'lead_capture':
        return isHindi ? 'कॉलबैक और जानकारी' : 'Instant answers & callbacks';
      case 'booking':
        return isHindi ? 'अपॉइंटमेंट और बुकिंग' : 'Answers & booking help';
      default:
        return isHindi
          ? 'सिर्फ इस कार्ड और सेवाओं की जानकारी'
          : 'Answers strictly from this card profile';
    }
  })();

  const agentWelcome = isHindi
    ? agent?.greetingHi?.trim() ||
      `नमस्ते! मैं ${businessName || fullName} का ${customAgentName ? `${customAgentName} ` : ''}असिस्टेंट हूं। आप सेवाओं के बारे में पूछ सकते हैं या यहीं अपना नाम और नंबर देकर सीधा संदेश भेज सकते हैं।`
    : agent?.greeting?.trim() ||
      `Hi! I'm ${customAgentName || `the assistant for ${businessName || fullName}`}. Ask about our services, or share your name & number here and I'll send your message straight to ${fullName}'s dashboard.`;

  const cardQuickPrompts =
    agent?.quickReplies && agent.quickReplies.length > 0
      ? agent.quickReplies.slice(0, 4)
      : isHindi
        ? [
            'मुझे सीधा संदेश / कॉलबैक भेजना है',
            `${businessName || fullName} क्या सेवाएं देते हैं?`,
            'संपर्क नंबर और समय बताएं',
          ]
        : [
            'I want to send a message / callback request',
            `What services does ${businessName || fullName} offer?`,
            'Share contact details & hours',
          ];

  return (
    <div
      className={`print-card-container mx-auto w-full transition-all ${
        previewMode === 'mobile' ? 'max-w-[440px]' : 'max-w-xl'
      }`}
    >
      <article
        className={`relative overflow-hidden border ${radiusClass}`}
        style={{
          backgroundColor: card.theme.backgroundColor,
          color: card.theme.textColor,
          borderColor: isGold ? 'rgba(212, 175, 55, 0.35)' : 'rgba(161, 161, 170, 0.22)',
          backgroundImage: isGlass
            ? `radial-gradient(circle at 85% 10%, ${card.theme.accentColor}22, transparent 55%)`
            : layout === 'monolith'
              ? `radial-gradient(circle at 15% 0%, ${card.theme.accentColor}16, transparent 50%)`
              : undefined,
        }}
      >
        {/* Top Accent Line */}
        <div
          className="h-1 w-full"
          style={{
            background: isGold
              ? 'linear-gradient(90deg, #B8860B, #F3D47C, #B8860B)'
              : card.theme.accentColor,
          }}
        />

        {/* Top Identity & Language Switch */}
        <div className="no-print flex items-center justify-between gap-3 border-b border-current/10 px-4 py-2.5 text-xs sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <BrandLogoBadge />
            <span className="truncate font-medium opacity-80">
              {businessName}
            </span>
            {isVip && (
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                style={{
                  backgroundColor: `${card.theme.accentColor}22`,
                  color: card.theme.accentColor,
                }}
                title="Verified Premium VIP Card"
              >
                <BadgeCheck className="h-3 w-3" />
                VIP
              </span>
            )}
            {card.cardType === 'personal' && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-500">
                <ShieldAlert className="h-3 w-3" />
                {isHindi ? 'पर्सनल कार्ड' : 'Personal Card'}
              </span>
            )}
          </div>

          {showControls && (card.language === 'bilingual' || Boolean(card.profile.fullNameHi)) && (
            <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-current/15 p-0.5">
              <button
                type="button"
                onClick={() => setDisplayLang('en')}
                className={`min-h-[28px] rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                  displayLang === 'en' ? 'bg-[#4F46E5] text-white' : 'opacity-70 hover:opacity-100'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setDisplayLang('hi')}
                className={`min-h-[28px] rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                  displayLang === 'hi' ? 'bg-[#4F46E5] text-white' : 'opacity-70 hover:opacity-100'
                }`}
              >
                हिं
              </button>
            </div>
          )}
        </div>

        {/* Layout-Specific Header */}
        {layout === 'split' ? (
          <div className="relative overflow-hidden border-b border-current/10">
            {card.profile.coverImage && (
              <div className="relative h-24 w-full overflow-hidden">
                <img
                  src={card.profile.coverImage}
                  alt={`${businessName} banner`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover opacity-30 blur-[1px] scale-105"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background: `linear-gradient(to bottom, transparent, ${card.theme.surfaceColor})`,
                  }}
                />
              </div>
            )}
            <div
              className={`flex items-center justify-between gap-4 px-5 pb-5 ${
                card.profile.coverImage ? 'relative -mt-8 pt-2' : 'pt-5'
              }`}
              style={{ backgroundColor: card.profile.coverImage ? undefined : card.theme.surfaceColor }}
            >
              <div className="min-w-0 flex-1">
                <span
                  className="inline-flex items-center gap-1 text-xs font-medium"
                  style={{ color: card.theme.accentColor }}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{businessName}</span>
                </span>
                <h2 className={`mt-1 break-words font-bold tracking-tight leading-tight ${titleScaleClass}`}>
                  {fullName}
                </h2>
                <p className="mt-1 break-words text-sm opacity-75">{jobTitle}</p>
                {card.business.tagline && (
                  <p className="mt-1 break-words text-xs opacity-60">{card.business.tagline}</p>
                )}
              </div>
              <AvatarBlock size="md" />
            </div>
          </div>
        ) : layout === 'executive' ? (
          <div className="border-b border-current/10">
            <div className="relative h-28 w-full overflow-hidden bg-zinc-900">
              {card.profile.coverImage ? (
                <img
                  src={card.profile.coverImage}
                  alt={`${businessName} cover`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover opacity-85"
                />
              ) : (
                <div
                  className="h-full w-full"
                  style={{
                    background: `linear-gradient(125deg, ${card.theme.accentColor}50, ${card.theme.surfaceColor} 70%)`,
                  }}
                />
              )}
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(to top, ${card.theme.backgroundColor}cc, transparent 60%)`,
                }}
              />
            </div>
            <div className="relative -mt-10 px-5 pb-5">
              <div className="flex items-end gap-3.5">
                <AvatarBlock size="md" />
                <div className="min-w-0 flex-1 pb-1">
                  <h2 className={`break-words font-bold tracking-tight leading-tight ${titleScaleClass}`}>
                    {fullName}
                  </h2>
                  <p className="break-words text-sm opacity-75">{jobTitle}</p>
                </div>
              </div>
              <p
                className="mt-2 truncate text-xs font-medium"
                style={{ color: card.theme.accentColor }}
              >
                {businessName}
              </p>
            </div>
          </div>
        ) : layout === 'storefront' ? (
          <div
            className="border-b border-current/10 p-5"
            style={{
              background: `linear-gradient(135deg, ${card.theme.surfaceColor}, ${card.theme.accentColor}12)`,
            }}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <span
                  className="text-xs font-medium capitalize"
                  style={{ color: card.theme.accentColor }}
                >
                  {card.business.category.replace('-', ' ')}
                </span>
                <h2 className={`mt-1 break-words font-bold tracking-tight ${titleScaleClass}`}>
                  {businessName}
                </h2>
                <p className="mt-0.5 break-words text-sm opacity-75">
                  {fullName} · {jobTitle}
                </p>
              </div>
              <AvatarBlock />
            </div>
            {card.business.businessHours && (
              <div className="mt-3.5 inline-flex items-center gap-2 text-xs opacity-80">
                <Clock className="h-3.5 w-3.5 shrink-0" style={{ color: card.theme.accentColor }} />
                <span className="break-words">{card.business.businessHours}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="relative border-b border-current/10">
            {card.profile.coverImage &&
              (layout === 'editorial' || layout === 'bento' || layout === 'monolith') && (
                <div className="relative h-24 w-full overflow-hidden">
                  <img
                    src={card.profile.coverImage}
                    alt={`${businessName} header`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover opacity-50"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background: `linear-gradient(to bottom, transparent, ${card.theme.surfaceColor})`,
                    }}
                  />
                </div>
              )}
            <div
              className={`p-5 ${
                card.profile.coverImage &&
                (layout === 'editorial' || layout === 'bento' || layout === 'monolith')
                  ? 'relative -mt-8'
                  : ''
              }`}
              style={{
                backgroundColor: isGlass ? 'rgba(255,255,255,0.03)' : card.theme.surfaceColor,
                backdropFilter: isGlass ? 'blur(12px)' : undefined,
              }}
            >
              <div className="flex items-center gap-4">
                <AvatarBlock />
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate text-xs font-medium"
                    style={{ color: card.theme.accentColor }}
                  >
                    {businessName}
                  </p>
                  <h2 className={`mt-0.5 break-words font-bold tracking-tight leading-snug ${titleScaleClass}`}>
                    {fullName}
                  </h2>
                  <p className="break-words text-sm opacity-75">{jobTitle}</p>
                  {card.business.tagline && (
                    <p className="mt-1 break-words text-xs opacity-60">{card.business.tagline}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Body Content */}
        <div className="space-y-4 p-4 sm:p-5">
          {bio && <p className={`break-words leading-relaxed opacity-85 ${bodyScaleClass}`}>{bio}</p>}

          {/* Personal Card Section (Aadhaar, DL, Medical, ICE, PIN Unlock) */}
          {card.cardType === 'personal' && (
            <PersonalCardSection
              slug={card.slug}
              personalInfo={card.personalInfo}
              accentColor={card.theme.accentColor}
              surfaceColor={card.theme.surfaceColor}
              isHindi={isHindi}
              isPreview={isPreview}
              isStudioPreview={isStudioPreview}
              onTrack={onTrack}
            />
          )}

          {/* Smart NFC Landing Mode Featured CTA */}
          {(() => {
            const nfc = card.nfcLanding;
            if (!nfc || !nfc.mode || nfc.mode === 'standard') return null;
            const rawUrl =
              nfc.mode === 'google_review'
                ? nfc.reviewUrl || card.contact.googleReviewUrl
                : nfc.mode === 'payment'
                  ? nfc.paymentUrl || safePaytmHref
                  : nfc.mode === 'menu'
                    ? nfc.menuUrl || card.contact.menuUrl
                    : nfc.mode === 'catalogue'
                      ? nfc.catalogueUrl || card.contact.catalogueUrl
                      : nfc.mode === 'appointment'
                        ? card.contact.bookingUrl || card.agentConfig?.bookingUrl || card.contact.website
                        : whatsappUrl;
            const href =
              nfc.mode === 'whatsapp'
                ? whatsappUrl
                : nfc.mode === 'payment'
                  ? rawUrl && validatePaymentUrl(rawUrl)
                    ? formatSafePaymentUrl(rawUrl, safeUpiId, businessName || fullName)
                    : ''
                  : rawUrl && validateSafeUrl(rawUrl)
                    ? formatSafeExternalUrl(rawUrl)
                    : '';
            if (!href) return null;
            const meta = {
              whatsapp: { label: 'Chat on WhatsApp Now', icon: MessageCircle, bg: '#16A34A', track: 'whatsapp_click' },
              google_review: { label: 'Leave Us a Google Review', icon: Star, bg: '#D97706', track: 'website_click' },
              payment: { label: 'Pay Instantly Online', icon: IndianRupee, bg: '#2563EB', track: 'website_click' },
              catalogue: { label: 'Browse Product Catalogue', icon: LayoutGrid, bg: card.theme.accentColor, track: 'website_click' },
              appointment: { label: 'Book an Appointment', icon: Calendar, bg: card.theme.accentColor, track: 'website_click' },
              menu: { label: 'Open Digital Menu', icon: UtensilsCrossed, bg: card.theme.accentColor, track: 'website_click' },
            }[nfc.mode];
            const ModeIcon = meta.icon;
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrack?.(meta.track)}
                className="no-print flex min-h-[52px] w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-lg transition-transform hover:scale-[1.01] active:scale-[0.99]"
                style={{ backgroundColor: meta.bg }}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <ModeIcon className="h-4.5 w-4.5 shrink-0" />
                  <span className="truncate">{nfc.ctaLabel?.trim() || meta.label}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0" />
              </a>
            );
          })()}

          {/* Primary Mobile-Friendly Actions: Save Contact & Share ONLY (QR & NFC live in Card Studio / Dashboard) */}
          {showControls && (
            <div className="no-print grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadVCard}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 active:scale-[0.99] whitespace-nowrap"
                style={buttonSurfaceStyle}
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>{isHindi ? 'सेव कॉन्टैक्ट' : 'Save Contact'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-current/15 px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-[0.99] whitespace-nowrap"
              >
                <Share2 className="h-4 w-4 shrink-0" style={{ color: card.theme.accentColor }} />
                <span>{isHindi ? 'शेयर करें' : 'Share'}</span>
              </button>
            </div>
          )}

          {/* Direct Contact Actions */}
          <div className="space-y-2">
            {card.contact.phone && (
              <a
                href={`tel:${card.contact.phone.replace(/[^\d+]/g, '')}`}
                onClick={() => onTrack?.('call_click')}
                className="group flex min-h-[50px] items-center justify-between gap-3 rounded-2xl border border-current/10 px-3.5 py-2.5 text-sm transition-colors hover:border-current/25"
                style={{ backgroundColor: card.theme.surfaceColor }}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                    style={{
                      backgroundColor: `${card.theme.accentColor}1a`,
                      color: card.theme.accentColor,
                    }}
                  >
                    <Phone className="h-4 w-4" />
                  </span>
                  <span className="truncate tabular-nums font-medium">{card.contact.phone}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 opacity-45" />
              </a>
            )}

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrack?.('whatsapp_click')}
                className="group flex min-h-[50px] items-center justify-between gap-3 rounded-2xl border border-current/10 px-3.5 py-2.5 text-sm transition-colors hover:border-emerald-500/40"
                style={{ backgroundColor: card.theme.surfaceColor }}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                    <MessageCircle className="h-4 w-4" />
                  </span>
                  <span className="truncate font-medium">
                    {isHindi ? 'WhatsApp पर बात करें' : 'WhatsApp Chat'}
                  </span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 opacity-45" />
              </a>
            )}

            {card.contact.email && (
              <a
                href={`mailto:${card.contact.email}`}
                onClick={() => onTrack?.('email_click')}
                className="group flex min-h-[50px] items-center justify-between gap-3 rounded-2xl border border-current/10 px-3.5 py-2.5 text-sm transition-colors hover:border-current/25"
                style={{ backgroundColor: card.theme.surfaceColor }}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                    style={{
                      backgroundColor: `${card.theme.accentColor}1a`,
                      color: card.theme.accentColor,
                    }}
                  >
                    <Mail className="h-4 w-4" />
                  </span>
                  <span className="truncate font-medium">{card.contact.email}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 opacity-45" />
              </a>
            )}

            {card.contact.website && validateSafeUrl(card.contact.website) && (
              <a
                href={formatSafeExternalUrl(card.contact.website)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrack?.('website_click')}
                className="group flex min-h-[50px] items-center justify-between gap-3 rounded-2xl border border-current/10 px-3.5 py-2.5 text-sm transition-colors hover:border-current/25"
                style={{ backgroundColor: card.theme.surfaceColor }}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                    style={{
                      backgroundColor: `${card.theme.accentColor}1a`,
                      color: card.theme.accentColor,
                    }}
                  >
                    <Globe className="h-4 w-4" />
                  </span>
                  <span className="truncate font-medium">{card.contact.website}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 opacity-45" />
              </a>
            )}
            {safeBookingUrl && (
              <a
                href={safeBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrack?.('website_click')}
                className="group flex min-h-[50px] items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: `${card.theme.accentColor}16`,
                  borderColor: `${card.theme.accentColor}55`,
                  color: card.theme.textColor,
                }}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: card.theme.accentColor }}
                  >
                    <Calendar className="h-4 w-4" />
                  </span>
                  <span className="truncate">
                    {isHindi ? 'अपॉइंटमेंट बुक करें' : 'Book Appointment'}
                  </span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 opacity-70" />
              </a>
            )}
          </div>

          {/* Google Review, Paytm / UPI & Main Business Links */}
          {(safeGoogleReviewUrl ||
            safePaytmHref ||
            safeUpiId ||
            safeMapsUrl ||
            safeStoreUrl ||
            safeCatalogueUrl ||
            safeMenuUrl) && (
            <section
              className="space-y-2"
              aria-label={isHindi ? 'मुख्य बिज़नेस लिंक' : 'Quick Business Links'}
            >
              {(safeGoogleReviewUrl || safePaytmHref) && (
                <div
                  className={`grid gap-2 ${
                    safeGoogleReviewUrl && safePaytmHref && previewMode !== 'mobile' && !isStudioPreview
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1'
                  }`}
                >
                  {safeGoogleReviewUrl && (
                    <a
                      href={safeGoogleReviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrack?.('website_click')}
                      className="flex min-h-[48px] items-center justify-between gap-2 rounded-2xl bg-amber-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 active:scale-[0.99]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Star className="h-4 w-4 shrink-0 fill-current" />
                        <span className="whitespace-nowrap">
                          {isHindi ? 'Google रिव्यू दें' : 'Google Review'}
                        </span>
                      </span>
                      <ArrowUpRight className="h-4 w-4 shrink-0 opacity-85" />
                    </a>
                  )}
                  {safePaytmHref && (
                    <a
                      href={safePaytmHref}
                      target={safePaytmHref.startsWith('upi://') ? undefined : '_blank'}
                      rel={safePaytmHref.startsWith('upi://') ? undefined : 'noopener noreferrer'}
                      onClick={() => onTrack?.('website_click')}
                      className="flex min-h-[48px] items-center justify-between gap-2 rounded-2xl bg-sky-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90 active:scale-[0.99]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <IndianRupee className="h-4 w-4 shrink-0" />
                        <span className="whitespace-nowrap">
                          {isHindi ? 'Paytm / UPI पे करें' : 'Paytm / UPI'}
                        </span>
                      </span>
                      <ArrowUpRight className="h-4 w-4 shrink-0 opacity-85" />
                    </a>
                  )}
                </div>
              )}

              {safeUpiId && (
                <div
                  className="flex min-h-[44px] items-center justify-between gap-2 rounded-2xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                      UPI ID
                    </span>
                    <p className="truncate font-mono-data text-xs font-semibold">
                      {safeUpiId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    {upiCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>{isHindi ? 'कॉपी हुआ' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{isHindi ? 'कॉपी' : 'Copy UPI'}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {(safeMapsUrl || safeStoreUrl || safeCatalogueUrl || safeMenuUrl) && (
                <div className="grid grid-cols-2 gap-2">
                  {safeMapsUrl && (
                    <a
                      href={safeMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrack?.('website_click')}
                      className="flex min-h-[46px] items-center gap-2 rounded-2xl border border-current/10 px-3 py-2 text-xs font-semibold transition-colors hover:border-current/25"
                      style={{ backgroundColor: card.theme.surfaceColor }}
                    >
                      <MapPin className="h-4 w-4 shrink-0 text-emerald-500" />
                      <span className="truncate">
                        {isHindi ? 'Google मैप्स' : 'Google Maps'}
                      </span>
                    </a>
                  )}
                  {safeStoreUrl && (
                    <a
                      href={safeStoreUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrack?.('website_click')}
                      className="flex min-h-[46px] items-center gap-2 rounded-2xl border border-current/10 px-3 py-2 text-xs font-semibold transition-colors hover:border-current/25"
                      style={{ backgroundColor: card.theme.surfaceColor }}
                    >
                      <ShoppingBag
                        className="h-4 w-4 shrink-0"
                        style={{ color: card.theme.accentColor }}
                      />
                      <span className="truncate">
                        {isHindi ? 'ऑनलाइन स्टोर' : 'Online Store'}
                      </span>
                    </a>
                  )}
                  {safeCatalogueUrl && (
                    <a
                      href={safeCatalogueUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrack?.('website_click')}
                      className="flex min-h-[46px] items-center gap-2 rounded-2xl border border-current/10 px-3 py-2 text-xs font-semibold transition-colors hover:border-current/25"
                      style={{ backgroundColor: card.theme.surfaceColor }}
                    >
                      <BookOpen
                        className="h-4 w-4 shrink-0"
                        style={{ color: card.theme.accentColor }}
                      />
                      <span className="truncate">
                        {isHindi ? 'कैटलॉग देखें' : 'Catalogue'}
                      </span>
                    </a>
                  )}
                  {safeMenuUrl && (
                    <a
                      href={safeMenuUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrack?.('website_click')}
                      className="flex min-h-[46px] items-center gap-2 rounded-2xl border border-current/10 px-3 py-2 text-xs font-semibold transition-colors hover:border-current/25"
                      style={{ backgroundColor: card.theme.surfaceColor }}
                    >
                      <UtensilsCrossed
                        className="h-4 w-4 shrink-0"
                        style={{ color: card.theme.accentColor }}
                      />
                      <span className="truncate">
                        {isHindi ? 'डिजिटल मेन्यू' : 'Digital Menu'}
                      </span>
                    </a>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Address & Hours */}
          {(address || (card.business.businessHours && layout !== 'storefront')) && (
            <div
              className="space-y-2 rounded-2xl border border-current/10 p-3.5 text-sm"
              style={{ backgroundColor: card.theme.surfaceColor }}
            >
              {address && (
                <div className="flex items-start gap-2.5">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0"
                    style={{ color: card.theme.accentColor }}
                  />
                  <span className="break-words opacity-90">{address}</span>
                </div>
              )}
              {card.business.businessHours && layout !== 'storefront' && (
                <div className="flex items-center gap-2.5 text-xs opacity-75">
                  <Clock
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: card.theme.accentColor }}
                  />
                  <span className="break-words">{card.business.businessHours}</span>
                </div>
              )}
            </div>
          )}

          {/* Custom Sections */}
          {card.sections.filter((s) => s.visible).length > 0 && (
            <div className="space-y-2.5">
              {card.sections
                .filter((s) => s.visible)
                .map((sec) => (
                  <div
                    key={sec.id}
                    className="rounded-2xl border border-current/10 p-3.5"
                    style={{ backgroundColor: card.theme.surfaceColor }}
                  >
                    <h3
                      className="text-xs font-semibold"
                      style={{ color: card.theme.accentColor }}
                    >
                      {(isHindi && sec.titleHi) || sec.title}
                    </h3>
                    <p className={`mt-1 break-words leading-relaxed opacity-85 ${bodyScaleClass}`}>
                      {(isHindi && sec.contentHi) || sec.content}
                    </p>
                  </div>
                ))}
            </div>
          )}

          {/* Business Services */}
          {visibleServices.length > 0 && (
            <section className="space-y-2.5" aria-label={isHindi ? 'सेवाएं' : 'Services'}>
              <div className="flex items-center gap-2 pt-1">
                <Briefcase className="h-4 w-4 shrink-0" style={{ color: card.theme.accentColor }} />
                <h3 className="text-xs font-bold uppercase tracking-wider opacity-85">
                  {isHindi ? 'हमारी सेवाएं' : 'Our Services'}
                </h3>
              </div>
              <div className="space-y-2.5">
                {visibleServices.map((svc) => {
                  const sTitle = (isHindi && svc.titleHi) || svc.title;
                  const sDesc = (isHindi && svc.descriptionHi) || svc.description;
                  const enquireHref = whatsappUrl
                    ? `${whatsappUrl}?text=${encodeURIComponent(`Hi ${businessName || fullName}, I would like to enquire about: ${sTitle}`)}`
                    : '';
                  return (
                    <div
                      key={svc.id}
                      className="rounded-2xl border border-current/10 p-3.5 transition-colors hover:border-current/25"
                      style={{ backgroundColor: card.theme.surfaceColor }}
                    >
                      <div className="flex items-start gap-3">
                        {svc.imageUrl && (
                          <img
                            src={svc.imageUrl}
                            alt={sTitle}
                            referrerPolicy="no-referrer"
                            className="h-16 w-16 shrink-0 rounded-xl border border-current/10 object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="break-words text-sm font-bold leading-snug">{sTitle}</h4>
                              {svc.category && (
                                <p className="mt-0.5 text-[11px] opacity-60">{svc.category}</p>
                              )}
                            </div>
                            {svc.price && (
                              <span
                                className="shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums"
                                style={{
                                  backgroundColor: `${card.theme.accentColor}20`,
                                  color: card.theme.accentColor,
                                }}
                              >
                                {svc.price}
                              </span>
                            )}
                          </div>
                          {sDesc && (
                            <p className={`mt-1.5 break-words leading-relaxed opacity-80 ${bodyScaleClass}`}>
                              {sDesc}
                            </p>
                          )}
                          {enquireHref && showControls && (
                            <a
                              href={enquireHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => onTrack?.('whatsapp_click')}
                              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500 hover:underline"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span>{isHindi ? 'WhatsApp पर पूछें' : 'Enquire on WhatsApp'}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Business Photo Gallery */}
          {visibleGallery.length > 0 && (
            <section className="space-y-2.5" aria-label={isHindi ? 'बिज़नेस फोटो' : 'Photo Gallery'}>
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <Images className="h-4 w-4 shrink-0" style={{ color: card.theme.accentColor }} />
                  <h3 className="text-xs font-bold uppercase tracking-wider opacity-85">
                    {isHindi ? 'फोटो गैलरी' : 'Photos & Gallery'}
                  </h3>
                </div>
                <span className="font-mono-data text-[11px] opacity-55">
                  {visibleGallery.length}
                </span>
              </div>
              <div className={`grid gap-2.5 ${previewMode === 'mobile' ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
                {visibleGallery.map((photo, idx) => {
                  const caption = (isHindi && photo.captionHi) || photo.caption;
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => setLightboxIdx(idx)}
                      className="group relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-current/10 text-left focus:outline-none focus:ring-2"
                      style={{ backgroundColor: card.theme.surfaceColor }}
                      aria-label={caption || `View business photo ${idx + 1}`}
                    >
                      <img
                        src={photo.imageUrl}
                        alt={caption || `${businessName || fullName} photo ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      {caption && (
                        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 via-black/45 to-transparent px-2.5 pb-1.5 pt-5 text-[11px] font-medium text-white">
                          {caption}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Social Links */}
          {card.socialLinks.filter((l) => l.visible && validateSafeUrl(l.url)).length > 0 && (
            <div className="flex flex-wrap gap-2">
              {card.socialLinks
                .filter((l) => l.visible && validateSafeUrl(l.url))
                .map((link) => (
                  <a
                    key={link.id}
                    href={formatSafeExternalUrl(link.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrack?.('social_click')}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-current/12 px-3 py-2 text-xs font-medium transition-colors hover:border-current/30"
                    style={{ backgroundColor: card.theme.surfaceColor }}
                  >
                    <span style={{ color: card.theme.accentColor }}>
                      <SocialIcon platform={link.platform} />
                    </span>
                    <span className="truncate max-w-[140px]">{link.label}</span>
                  </a>
                ))}
            </div>
          )}

          {/* Direct Message Form (Visitors can message the card owner straight to Customer Dashboard) */}
          {showControls && (
            <div className="no-print pt-1">
              <CardMessageBox
                cardId={card.id}
                cardTitle={card.title}
                slug={card.slug}
                businessName={businessName || fullName}
                ownerName={fullName || businessName}
                accentColor={card.theme.accentColor}
                isHindi={isHindi}
                isPreview={!canSendMessages}
                surfaceColor={card.theme.surfaceColor}
              />
            </div>
          )}

          {/* Card AI status indicator in preview mode only; live public cards use the floating Ask AI button */}
          {showControls && (isPreview || showLeadCapture) && (
            <div className="no-print space-y-2.5 pt-1">
              {isPreview && !agentEnabled && (
                <div
                  className="flex items-center gap-2.5 rounded-2xl border border-current/10 px-4 py-2.5 text-xs opacity-65"
                  style={{ backgroundColor: card.theme.surfaceColor }}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  <span>AI Agent is currently disabled for this card.</span>
                </div>
              )}
              {isPreview && agentEnabled && (
                <div
                  className="flex items-center justify-between gap-2 rounded-2xl border border-current/10 px-4 py-2.5 text-xs opacity-85"
                  style={{ backgroundColor: card.theme.surfaceColor }}
                >
                  <span className="flex min-w-0 items-center gap-2 truncate">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: card.theme.accentColor }} />
                    <span className="truncate">
                      {`${customAgentName || 'Card AI Agent'} floating button activates when published.`}
                    </span>
                  </span>
                  <span
                    className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold text-white"
                    style={{ backgroundColor: card.theme.accentColor }}
                  >
                    Ask AI
                  </span>
                </div>
              )}

              {/* Inline Lead Capture / Request Callback Action (Pro+ AI Agent) */}
              {showLeadCapture && (
                <div
                  className="rounded-2xl border border-current/12 p-3.5"
                  style={{ backgroundColor: card.theme.surfaceColor }}
                >
                  {!callbackOpen && !cbDone ? (
                    <button
                      type="button"
                      onClick={() => setCallbackOpen(true)}
                      className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold"
                    >
                      <span className="flex items-center gap-2">
                        <PhoneCall className="h-4 w-4 shrink-0" style={{ color: card.theme.accentColor }} />
                        <span>
                          {isHindi ? 'कॉलबैक का अनुरोध करें' : 'Request a Quick Callback'}
                        </span>
                      </span>
                      <span
                        className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase text-white"
                        style={{ backgroundColor: card.theme.accentColor }}
                      >
                        {isHindi ? 'फ्री' : 'Instant'}
                      </span>
                    </button>
                  ) : cbDone ? (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2 font-medium text-emerald-500">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>
                          {isHindi
                            ? 'अनुरोध भेज दिया गया! जल्द संपर्क किया जाएगा।'
                            : `Callback request sent to ${fullName || businessName}!`}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCbDone(false);
                          setCallbackOpen(false);
                        }}
                        className="text-[11px] opacity-65 hover:opacity-100"
                      >
                        {isHindi ? 'बंद करें' : 'Done'}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleCallbackSubmit} className="space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 font-bold">
                          <PhoneCall className="h-3.5 w-3.5" style={{ color: card.theme.accentColor }} />
                          {isHindi ? 'कॉलबैक अनुरोध' : 'Request Callback'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCallbackOpen(false)}
                          className="text-[11px] opacity-60 hover:opacity-100"
                        >
                          {isHindi ? 'रद्द करें' : 'Cancel'}
                        </button>
                      </div>
                      {cbError && <p className="text-[11px] text-red-400">{cbError}</p>}
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          required
                          placeholder={isHindi ? 'आपका नाम' : 'Your name'}
                          value={cbName}
                          onChange={(e) => setCbName(e.target.value)}
                          className="h-9 rounded-lg border border-current/15 bg-transparent px-2.5 text-xs outline-none focus:border-current/40"
                        />
                        <input
                          type="tel"
                          required
                          placeholder={isHindi ? 'मोबाइल नंबर' : 'Phone / WhatsApp'}
                          value={cbPhone}
                          onChange={(e) => setCbPhone(e.target.value)}
                          className="h-9 rounded-lg border border-current/15 bg-transparent px-2.5 text-xs outline-none focus:border-current/40"
                        />
                      </div>
                      <input
                        type="text"
                        placeholder={isHindi ? 'किस बारे में बात करनी है? (वैकल्पिक)' : 'Topic / best time to call (optional)'}
                        value={cbNote}
                        onChange={(e) => setCbNote(e.target.value)}
                        className="h-9 w-full rounded-lg border border-current/15 bg-transparent px-2.5 text-xs outline-none focus:border-current/40"
                      />
                      <button
                        type="submit"
                        disabled={cbSending}
                        className="h-9 w-full rounded-lg text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                        style={{ backgroundColor: card.theme.accentColor }}
                      >
                        {cbSending
                          ? isHindi
                            ? 'भेजा जा रहा है...'
                            : 'Sending...'
                          : isHindi
                            ? 'कॉलबैक बुक करें'
                            : 'Send Callback Request'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Minimal Footer (White-label hides branding watermark for Business & Premium) */}
          <div className={`flex items-center justify-between border-t border-current/10 pt-3 text-[11px] opacity-55 ${!isPreview && showControls && agentEnabled && canUseCardAi ? 'pb-12 sm:pb-0' : ''}`}>
            <span className="truncate">{businessName || fullName}</span>
            {hideBranding ? (
              <span className="shrink-0 font-medium">
                {isVip ? 'Verified VIP' : 'Direct Card'}
              </span>
            ) : (
              <span className="font-mono-data shrink-0">/card/{card.slug}</span>
            )}
          </div>
        </div>
      </article>

      {!isPreview && showControls && agentEnabled && canUseCardAi && (
        <AssistantFab
          title={agentTitle}
          subtitle={agentGoalSubtitle}
          placeholder={isHindi ? 'सवाल पूछें...' : `Ask ${customAgentName || businessName || fullName}...`}
          quickPrompts={cardQuickPrompts}
          onSendMessage={handleCardAssistantMessage}
          welcomeMessage={agentWelcome}
          accentColor={card.theme.accentColor}
          buttonLabel={isHindi ? 'AI से पूछें' : 'Ask AI'}
          closeLabel={isHindi ? 'बंद करें' : 'Close AI'}
          ariaLabel={agentTitle}
          maxHeightClass="max-h-[320px]"
        />
      )}

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        slug={card.slug}
        fullName={fullName}
        businessName={businessName}
        hideQrOption
        onTrack={onTrack}
      />

      {lightboxIdx !== null && visibleGallery[lightboxIdx] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Business photo preview"
          onClick={() => setLightboxIdx(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            aria-label="Close photo preview"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>

          {visibleGallery.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIdx((lightboxIdx - 1 + visibleGallery.length) % visibleGallery.length);
              }}
              aria-label="Previous photo"
              className="absolute left-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 sm:left-6"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] max-w-3xl flex-col items-center gap-3"
          >
            <img
              src={visibleGallery[lightboxIdx].imageUrl}
              alt={visibleGallery[lightboxIdx].caption || `${businessName || fullName} photo`}
              className="max-h-[75vh] w-auto rounded-2xl object-contain"
            />
            <div className="flex items-center gap-3 text-center text-xs text-white/85">
              <span>
                {(isHindi && visibleGallery[lightboxIdx].captionHi) ||
                  visibleGallery[lightboxIdx].caption ||
                  `${businessName || fullName}`}
              </span>
              <span className="font-mono-data text-white/50">
                {lightboxIdx + 1} / {visibleGallery.length}
              </span>
            </div>
          </div>

          {visibleGallery.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIdx((lightboxIdx + 1) % visibleGallery.length);
              }}
              aria-label="Next photo"
              className="absolute right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 sm:right-6"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
