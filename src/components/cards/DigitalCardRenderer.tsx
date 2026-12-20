import { useState } from 'react';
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
  ShieldCheck,
  ArrowUpRight,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api/client';
import { CARD_TEMPLATES } from '../../constants/plans';
import type { DigitalCard, SocialPlatform } from '../../types';
import {
  formatSafeExternalUrl,
  generateVCardString,
  validateSafeUrl,
} from '../../utils/cardLogic';
import { ShareModal } from './ShareModal';
import { CardMessageBox } from './CardMessageBox';
import { AssistantWidget, type AssistantMessage } from '../ui/AssistantWidget';

interface DigitalCardRendererProps {
  card: DigitalCard;
  previewMode?: 'desktop' | 'mobile';
  showControls?: boolean;
  onTrack?: (event: string) => void;
  isPreview?: boolean;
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
}: DigitalCardRendererProps) {
  const [displayLang, setDisplayLang] = useState<'en' | 'hi'>(
    card.language === 'hi' ? 'hi' : 'en',
  );
  const [shareOpen, setShareOpen] = useState(false);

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

  const isGold = card.templateId === 'luxury-gold';
  const isGlass = layout === 'glass';
  const canUseCardAi = !isPreview && card.status === 'published' && Boolean(card.slug);

  const handleCardAssistantMessage = async (
    message: string,
    history: AssistantMessage[],
  ): Promise<string> => {
    const res = await api.askCardAssistant(
      card.slug,
      message,
      history.map((m) => ({ role: m.role, text: m.content })),
    );
    return res.reply;
  };

  const cardQuickPrompts = isHindi
    ? [
        `${businessName || fullName} क्या सेवाएं देते हैं?`,
        'संपर्क नंबर और समय बताएं',
        'पता क्या है?',
      ]
    : [
        `What services does ${businessName || fullName} offer?`,
        'Share contact details & hours',
        'Where are they located?',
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
          </div>

          {showControls && (card.language === 'bilingual' || Boolean(card.profile.fullNameHi)) && (
            <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-current/15 p-0.5">
              <button
                type="button"
                onClick={() => setDisplayLang('en')}
                className={`min-h-[28px] rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                  displayLang === 'en' ? 'bg-[#FF4D00] text-white' : 'opacity-70 hover:opacity-100'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setDisplayLang('hi')}
                className={`min-h-[28px] rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                  displayLang === 'hi' ? 'bg-[#FF4D00] text-white' : 'opacity-70 hover:opacity-100'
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
          </div>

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
                isPreview={!canUseCardAi}
                surfaceColor={card.theme.surfaceColor}
              />
            </div>
          )}

          {/* Dedicated Card AI Assistant (Strictly scoped to this card owner) */}
          {showControls && (
            <div className="no-print pt-1">
              {canUseCardAi ? (
                <AssistantWidget
                  mode="card"
                  defaultOpen={false}
                  title={isHindi ? `${businessName || fullName} असिस्टेंट` : `Ask about ${businessName || fullName}`}
                  subtitle={
                    isHindi
                      ? 'सिर्फ इस कार्ड और सेवाओं की जानकारी'
                      : 'Answers strictly from this card profile'
                  }
                  placeholder={isHindi ? 'सवाल पूछें...' : `Ask about ${businessName || fullName}...`}
                  quickPrompts={cardQuickPrompts}
                  onSendMessage={handleCardAssistantMessage}
                  welcomeMessage={
                    isHindi
                      ? `नमस्ते! मैं ${businessName || fullName} का असिस्टेंट हूं। सेवाओं, संपर्क या समय के बारे में पूछें।`
                      : `Hi! I can answer questions strictly about ${fullName} and ${businessName}. What would you like to know?`
                  }
                  accentColor={card.theme.accentColor}
                  maxHeightClass="max-h-[260px]"
                />
              ) : (
                <div
                  className="flex items-center gap-3 rounded-2xl border border-current/10 px-4 py-3 text-xs opacity-75"
                  style={{ backgroundColor: card.theme.surfaceColor }}
                >
                  <Sparkles className="h-4 w-4 shrink-0" style={{ color: card.theme.accentColor }} />
                  <span>
                    Card AI Assistant activates automatically once you publish this card.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Minimal Footer */}
          <div className="flex items-center justify-between border-t border-current/10 pt-3 text-[11px] opacity-55">
            <span className="truncate">{businessName}</span>
            <span className="font-mono-data shrink-0">/card/{card.slug}</span>
          </div>
        </div>
      </article>

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        slug={card.slug}
        fullName={fullName}
        businessName={businessName}
        hideQrOption
        onTrack={onTrack}
      />
    </div>
  );
}
