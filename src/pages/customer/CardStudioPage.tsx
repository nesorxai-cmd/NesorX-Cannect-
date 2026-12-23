import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Bot,
  BookOpen,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  GripVertical,
  History,
  Image as ImageIcon,
  IndianRupee,
  Lock,
  MapPin,
  Monitor,
  Plus,
  QrCode,
  Redo2,
  Save,
  Share2,
  ShieldAlert,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  Upload,
  UtensilsCrossed,
  Wifi,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  isCloudSyncActive,
  loadCardsLocalMirror,
  loadMyCardsFromCloud,
  saveCardLocalMirror,
  saveCardToCloud,
} from '../../services/firestoreSync';
import { useApp } from '../../contexts/AppContext';
import { CARD_TEMPLATES } from '../../constants/plans';
import { cardHasMissingAssetsInCloud, mergeCardSafely } from '../../utils/cardMergeLogic';
import type {
  AgentGoal,
  AgentTone,
  CardAgentConfig,
  CardSection,
  DigitalCard,
  IndustryCategory,
  NfcLandingMode,
  PlanId,
  SocialLink,
  SocialPlatform,
  TemplateId,
} from '../../types';
import {
  PLAN_ENTITLEMENTS,
  canAccessPlanTier,
  resolveEffectivePlan,
} from '../../utils/planEntitlements';
import {
  computeCardQualityScore,
  isValidUpiId,
  normalizeSlug,
  sanitizeCardImportJson,
  validatePaymentUrl,
  validateSafeUrl,
} from '../../utils/cardLogic';
import { DigitalCardRenderer } from '../../components/cards/DigitalCardRenderer';
import { PersonalInfoEditor } from '../../components/cards/PersonalInfoEditor';
import { AiBioAssistant } from '../../components/cards/AiBioAssistant';
import {
  DEFAULT_PERSONAL_VISIBILITY,
  ensurePersonalCardSlug,
  resolveCardTypeSlug,
} from '../../utils/personalCardLogic';
import { QRModal } from '../../components/cards/QRModal';
import { NfcSetupModal } from '../../components/cards/NfcSetupModal';
import { ShareModal } from '../../components/cards/ShareModal';
import { PageTransition } from '../../components/animations/PageTransition';

function createEmptyCard(
  ownerName: string,
  ownerEmail: string,
  ownerPhone: string,
  businessName: string,
  cardType: 'business' | 'personal' = 'business',
): DigitalCard {
  const now = new Date().toISOString();
  const baseName = cardType === 'personal' ? ownerName || 'my-card' : businessName || ownerName || `card-${Date.now().toString().slice(-4)}`;
  const baseSlug = normalizeSlug(baseName) || `card-${Date.now().toString().slice(-4)}`;
  const rand = Math.random().toString(36).slice(2, 5);
  const rawSlug = `${baseSlug.slice(0, 32)}-${rand}`;
  const slug = cardType === 'personal' ? ensurePersonalCardSlug(rawSlug, ownerName) : rawSlug;
  return {
    id: 'new',
    ownerId: '',
    slug,
    title:
      cardType === 'personal'
        ? `${ownerName || 'My'} Personal Card`
        : `${businessName || ownerName || 'My'} Connect Card`,
    status: 'draft',
    isPublic: false,
    templateId: 'orange-tech',
    language: 'bilingual',
    cardType,
    personalInfo:
      cardType === 'personal'
        ? {
            hideAllSensitive: false,
            visibility: { ...DEFAULT_PERSONAL_VISIBILITY },
            documents: [],
          }
        : undefined,
    profile: {
      fullName: ownerName || '',
      fullNameHi: '',
      jobTitle: 'Founder & Managing Director',
      jobTitleHi: '',
      bio: '',
      bioHi: '',
      profileImage: '',
      coverImage: '',
    },
    business: {
      businessName: businessName || '',
      businessNameHi: '',
      businessLogo: '',
      tagline: '',
      category: 'startup',
      address: '',
      addressHi: '',
      businessHours: 'Mon – Sat · 10:00 AM – 7:00 PM',
    },
    contact: {
      phone: ownerPhone || '',
      whatsapp: ownerPhone || '',
      email: ownerEmail || '',
      website: '',
    },
    socialLinks: [
      { id: 'soc_1', platform: 'instagram', label: 'Instagram', url: '', visible: true },
    ],
    sections: [
      {
        id: 'sec_1',
        type: 'services',
        title: 'Key Offerings',
        titleHi: 'मुख्य सेवाएं',
        content: 'Describe your core products, consultations, or service highlights here.',
        contentHi: '',
        visible: true,
      },
    ],
    theme: {
      backgroundColor: '#0C0C0D',
      surfaceColor: '#16161A',
      textColor: '#FFFFFF',
      accentColor: '#4F46E5',
      borderRadius: 'lg',
      buttonStyle: 'solid',
      fontScale: 'standard',
    },
    version: 1,
    versions: [],
    createdAt: now,
    updatedAt: now,
  };
}

const INDUSTRY_OPTIONS: Array<{ value: IndustryCategory; label: string }> = [
  { value: 'startup', label: 'Startup / Tech' },
  { value: 'individual', label: 'Individual / Executive' },
  { value: 'shop-owner', label: 'Retail / Shop Owner' },
  { value: 'consultant', label: 'Consultant / Advisor' },
  { value: 'corporate', label: 'Corporate / Agency' },
  { value: 'real-estate', label: 'Real Estate' },
  { value: 'restaurant', label: 'Restaurant / Cafe' },
  { value: 'creator', label: 'Creator / Portfolio' },
];

const SOCIAL_OPTIONS: SocialPlatform[] = [
  'instagram',
  'youtube',
  'linkedin',
  'facebook',
  'x',
  'telegram',
  'pinterest',
  'website',
  'custom',
];

export function CardStudioPage() {
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const templateParam = searchParams.get('template') as TemplateId | null;
  const typeParam =
    searchParams.get('type') === 'personal'
      ? 'personal'
      : searchParams.get('type') === 'business'
        ? 'business'
        : null;
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { user, notify } = useApp();

  const [card, setCard] = useState<DigitalCard>(() =>
    createEmptyCard(
      user?.fullName || '',
      user?.email || '',
      user?.phone || '',
      user?.businessName || '',
      typeParam || 'business',
    ),
  );
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [activeTab, setActiveTab] = useState<'identity' | 'personal' | 'contact' | 'sections' | 'design' | 'agent' | 'versions'>(
    isNew && typeParam === 'personal' ? 'personal' : 'identity',
  );
  const [effectivePlan, setEffectivePlan] = useState<PlanId>('free');
  const [templateTierFilter, setTemplateTierFilter] = useState<'all' | PlanId>('all');
  const [quickRepliesText, setQuickRepliesText] = useState('');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('mobile');
  const [slugStatus, setSlugStatus] = useState<{ checking: boolean; available: boolean; reason?: string }>({
    checking: false,
    available: true,
  });

  // Undo / Redo Stacks
  const [undoStack, setUndoStack] = useState<DigitalCard[]>([]);
  const [redoStack, setRedoStack] = useState<DigitalCard[]>([]);
  const [draggedSectionIdx, setDraggedSectionIdx] = useState<number | null>(null);
  const [lastAutosavedAt, setLastAutosavedAt] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [nfcOpen, setNfcOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const draftStorageKey = `nx_studio_draft_${user?.id || 'anon'}_${isNew ? 'new' : id}`;

  // Load user's effective subscription plan for tier badges & AI Agent capabilities
  useEffect(() => {
    let active = true;
    api
      .getMySubscription()
      .then((res) => {
        if (!active) return;
        setEffectivePlan(resolveEffectivePlan(res.current));
      })
      .catch(() => {
        if (active) setEffectivePlan('free');
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Keep quickRepliesText synced when switching/loading cards
  useEffect(() => {
    if (card.agentConfig?.quickReplies?.length) {
      setQuickRepliesText(card.agentConfig.quickReplies.join(', '));
    } else if (!loading) {
      setQuickRepliesText('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id, loading]);

  // Load existing card, apply ?template= query param, or restore local draft
  useEffect(() => {
    if (isNew) {
      const requestedTemplate = templateParam
        ? CARD_TEMPLATES.find((t) => t.id === templateParam)
        : undefined;

      if (requestedTemplate || typeParam) {
        const fresh = createEmptyCard(
          user?.fullName || '',
          user?.email || '',
          user?.phone || '',
          user?.businessName || '',
          typeParam || 'business',
        );
        setCard(
          requestedTemplate
            ? {
                ...fresh,
                templateId: requestedTemplate.id,
                theme: {
                  ...fresh.theme,
                  backgroundColor: requestedTemplate.defaults.backgroundColor,
                  surfaceColor: requestedTemplate.defaults.surfaceColor,
                  textColor: requestedTemplate.defaults.textColor,
                  accentColor: requestedTemplate.defaults.accentColor,
                },
              }
            : fresh,
        );
        if (typeParam === 'personal') {
          setActiveTab('personal');
        }
        setLoading(false);
        return;
      }

      const savedDraft = localStorage.getItem(draftStorageKey);
      if (savedDraft) {
        try {
          const parsed = JSON.parse(savedDraft) as DigitalCard;
          if (parsed && parsed.profile) {
            setCard(parsed);
          }
        } catch {
          // ignore malformed draft
        }
      }
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    api
      .getMyCards()
      .then(async (res) => {
        if (cancelled) return;
        let found = res.cards.find((c) => c.id === id);
        if (!found && isCloudSyncActive()) {
          const cloudCards = await loadMyCardsFromCloud().catch(() => []);
          const cloudFound = cloudCards.find((c) => c.id === id);
          if (cloudFound) {
            await api.syncCards([cloudFound]).catch(() => {});
            found = cloudFound;
          }
        } else if (
          found &&
          isCloudSyncActive() &&
          (!found.profile?.profileImage || !found.profile?.coverImage || !found.business?.businessLogo)
        ) {
          const cloudCards = await loadMyCardsFromCloud().catch(() => []);
          const cloudFound = cloudCards.find((c) => c.id === id);
          if (cloudFound && cardHasMissingAssetsInCloud(cloudFound, found)) {
            const merged = mergeCardSafely(found, cloudFound);
            await api.syncCards([merged]).catch(() => {});
            found = merged;
          }
        }
        if (!found && user?.email) {
          const mirrorFound = loadCardsLocalMirror(user.email).find((c) => c.id === id);
          if (mirrorFound) {
            await api.syncCards([mirrorFound]).catch(() => {});
            found = mirrorFound;
          }
        }
        if (cancelled) return;
        if (!found) {
          notify('Card not found or access denied.', 'error');
          navigate('/dashboard/cards', { replace: true });
          return;
        }
        setCard(found);
      })
      .catch(async (err) => {
        if (isCloudSyncActive()) {
          const cloudCards = await loadMyCardsFromCloud().catch(() => []);
          const cloudFound = cloudCards.find((c) => c.id === id);
          if (!cancelled && cloudFound) {
            await api.syncCards([cloudFound]).catch(() => {});
            setCard(cloudFound);
            return;
          }
        }
        if (user?.email) {
          const mirrorFound = loadCardsLocalMirror(user.email).find((c) => c.id === id);
          if (!cancelled && mirrorFound) {
            await api.syncCards([mirrorFound]).catch(() => {});
            setCard(mirrorFound);
            return;
          }
        }
        if (!cancelled) {
          notify(err instanceof Error ? err.message : 'Could not load card.', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, isNew, templateParam, typeParam, draftStorageKey, navigate, notify, user?.fullName, user?.email, user?.phone, user?.businessName]);

  // Local autosave on edit
  useEffect(() => {
    if (loading) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(draftStorageKey, JSON.stringify(card));
        setLastAutosavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } catch {
        // quota exceeded (e.g., large uploaded preview image)
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [card, loading, draftStorageKey]);

  // Real-time Slug Availability Check
  useEffect(() => {
    const clean =
      card.cardType === 'personal'
        ? ensurePersonalCardSlug(card.slug, card.profile.fullName || user?.fullName)
        : normalizeSlug(card.slug);
    if (clean.length < 3) {
      setSlugStatus({ checking: false, available: false, reason: 'Minimum 3 characters required.' });
      return;
    }
    let active = true;
    setSlugStatus((prev) => ({ ...prev, checking: true }));
    const timer = window.setTimeout(() => {
      api
        .checkSlug(clean, isNew ? undefined : card.id, card.cardType || 'business')
        .then((res) => {
          if (!active) return;
          setSlugStatus({ checking: false, available: res.available, reason: res.reason });
        })
        .catch(() => {
          if (!active) return;
          setSlugStatus({ checking: false, available: true });
        });
    }, 320);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [card.slug, card.id, card.cardType, card.profile.fullName, isNew, user?.fullName]);

  const commitChange = useCallback((updater: (prev: DigitalCard) => DigitalCard) => {
    setCard((prev) => {
      const next = updater(prev);
      setUndoStack((stack) => [prev, ...stack].slice(0, 25));
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const [previous, ...rest] = undoStack;
    setRedoStack((r) => [card, ...r].slice(0, 25));
    setUndoStack(rest);
    setCard(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const [next, ...rest] = redoStack;
    setUndoStack((u) => [card, ...u].slice(0, 25));
    setRedoStack(rest);
    setCard(next);
  };

  const MAX_IMAGE_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB (supports 10 MB+ photos)

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });

  const optimizeImageForCard = async (
    file: File,
    field: 'profileImage' | 'coverImage' | 'businessLogo',
  ): Promise<string> => {
    const rawDataUrl = await readFileAsDataUrl(file);
    const MAX_TARGET_DATA_URL = 780_000;
    // Keep already-compact standard images untouched
    if (
      rawDataUrl.length <= MAX_TARGET_DATA_URL &&
      /^data:image\/(jpeg|jpg|png|webp|avif);base64,/i.test(rawDataUrl)
    ) {
      return rawDataUrl;
    }

    const baseMaxWidth = field === 'coverImage' ? 1600 : field === 'profileImage' ? 900 : 600;
    const isAlphaFormat = file.type === 'image/png' || file.type === 'image/webp';

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const widths = [baseMaxWidth, Math.min(baseMaxWidth, 1200), 900, 680, 520];
        const qualities = [field === 'coverImage' ? 0.84 : 0.82, 0.74, 0.64, 0.54, 0.44];
        for (let i = 0; i < widths.length; i += 1) {
          const maxW = widths[i];
          const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
          const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
          const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          if (!isAlphaFormat || i >= 2) {
            ctx.fillStyle = '#090B12';
            ctx.fillRect(0, 0, targetW, targetH);
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const outputMime = isAlphaFormat && i < 2 ? 'image/webp' : 'image/jpeg';
          const optimized = canvas.toDataURL(outputMime, qualities[i]);
          if (optimized && optimized.length <= MAX_TARGET_DATA_URL) {
            resolve(optimized);
            return;
          }
        }
        resolve(rawDataUrl);
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });
  };

  const handleImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    field: 'profileImage' | 'coverImage' | 'businessLogo',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validMime = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type);
    const validExt = /\.(jpe?g|png|webp|avif)$/i.test(file.name);
    if (!validMime && !validExt) {
      notify('Only JPG, PNG, WEBP, or AVIF images are allowed.', 'error');
      return;
    }
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      notify('Image size must be under 25 MB.', 'error');
      return;
    }
    try {
      const dataUrl = await optimizeImageForCard(file, field);
      commitChange((prev) =>
        field === 'businessLogo'
          ? { ...prev, business: { ...prev.business, businessLogo: dataUrl } }
          : { ...prev, profile: { ...prev.profile, [field]: dataUrl } },
      );
      notify(
        file.size > 1_000_000
          ? 'Large photo added & optimized for fast card loading.'
          : 'Image updated in preview.',
        'success',
      );
    } catch {
      notify('Could not process this image. Please try another photo.', 'error');
    }
  };

  const handleApplyTemplate = (tplId: TemplateId) => {
    const tpl = CARD_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    commitChange((prev) => ({
      ...prev,
      templateId: tplId,
      theme: {
        ...prev.theme,
        backgroundColor: tpl.defaults.backgroundColor,
        surfaceColor: tpl.defaults.surfaceColor,
        textColor: tpl.defaults.textColor,
        accentColor: tpl.defaults.accentColor,
      },
    }));
  };

  const handleMoveSection = (index: number, delta: number) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= card.sections.length) return;
    commitChange((prev) => {
      const nextSections = [...prev.sections];
      const [moved] = nextSections.splice(index, 1);
      nextSections.splice(targetIdx, 0, moved);
      return { ...prev, sections: nextSections };
    });
  };

  const handleSectionDrop = (targetIndex: number, e: DragEvent) => {
    e.preventDefault();
    if (draggedSectionIdx === null || draggedSectionIdx === targetIndex) return;
    commitChange((prev) => {
      const nextSections = [...prev.sections];
      const [moved] = nextSections.splice(draggedSectionIdx, 1);
      nextSections.splice(targetIndex, 0, moved);
      return { ...prev, sections: nextSections };
    });
    setDraggedSectionIdx(null);
  };

  const handleGenerateSlug = () => {
    const base =
      normalizeSlug(
        card.cardType === 'personal'
          ? card.profile.fullName || user?.fullName || 'my-card'
          : card.business.businessName || card.profile.fullName || 'my-card',
      ) || 'my-card';
    const raw = `${base.slice(0, 30)}-${Math.random().toString(36).slice(2, 6)}`;
    const next = resolveCardTypeSlug(raw, card.cardType, card.profile.fullName || user?.fullName);
    commitChange((p) => ({ ...p, slug: next }));
    setPublishError('');
  };

  const handleOpenOrCreatePaired = async () => {
    if (isNew) {
      notify('Save this card first, then you can create a separate companion card in 1 click.', 'info');
      return;
    }
    setPairingBusy(true);
    try {
      const res = await api.createPairedCard(card.id);
      saveCardLocalMirror(res.card, user?.email);
      if (isCloudSyncActive()) {
        await saveCardToCloud(res.card).catch(() => {});
      }
      const companionLabel = res.card.cardType === 'personal' ? 'Personal Card' : 'Business Card';
      notify(
        res.alreadyExists
          ? `Opened your separate ${companionLabel} (/card/${res.card.slug}).`
          : `Created separate ${companionLabel} at /card/${res.card.slug}!`,
        'success',
      );
      navigate(`/dashboard/cards/${res.card.id}/edit`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create companion card.', 'error');
    } finally {
      setPairingBusy(false);
    }
  };

  const handleSave = async (publishNow?: boolean) => {
    setPublishError('');
    const cleanSlug =
      card.cardType === 'personal'
        ? ensurePersonalCardSlug(card.slug, card.profile.fullName || user?.fullName)
        : normalizeSlug(card.slug);
    if (cleanSlug.length < 3) {
      const msg = 'Card URL slug must be at least 3 English letters/numbers. Click "Auto Slug" or type a slug.';
      setActiveTab('identity');
      setPublishError(msg);
      notify(msg, 'error');
      return;
    }
    if (!slugStatus.available && slugStatus.reason) {
      setActiveTab('identity');
      setPublishError(slugStatus.reason);
      notify(slugStatus.reason, 'error');
      return;
    }
    if (!card.profile.fullName.trim()) {
      const msg = 'Full Name is required before saving or publishing your card.';
      setActiveTab('identity');
      setPublishError(msg);
      notify(msg, 'error');
      return;
    }
    const pendingPin = card.personalInfo?.newEmergencyPin?.trim();
    if (pendingPin && !/^\d{4,6}$/.test(pendingPin)) {
      const msg = 'Verification PIN must be 4 to 6 digits.';
      setActiveTab('personal');
      setPublishError(msg);
      notify(msg, 'error');
      return;
    }
    setSaving(true);
    const nextStatus = publishNow === true ? 'published' : publishNow === false ? 'draft' : card.status;
    const payload: Partial<DigitalCard> & { expectedVersion?: number } = {
      ...card,
      slug: cleanSlug,
      status: nextStatus,
      isPublic: nextStatus === 'published',
      expectedVersion: isNew ? undefined : card.version,
    };

    try {
      if (isNew) {
        const res = await api.createCard(payload);
        saveCardLocalMirror(res.card, user?.email);
        let cloudState: 'synced' | 'partial' | 'no_cloud_auth' | 'failed' = 'no_cloud_auth';
        if (isCloudSyncActive()) {
          cloudState = await saveCardToCloud(res.card).catch((cloudErr) => {
            console.warn('Cloud card backup failed:', cloudErr);
            return 'failed' as const;
          });
        }
        localStorage.removeItem(draftStorageKey);
        setCard(res.card);
        notify(
          cloudState === 'synced'
            ? nextStatus === 'published'
              ? 'Card created, published live & backed up with all images to cloud!'
              : 'Draft card created & backed up with all images to cloud!'
            : cloudState === 'partial'
              ? 'Card saved! Some images are still retrying cloud backup.'
              : cloudState === 'failed'
                ? 'Card saved! Cloud backup will retry automatically next time you open My Cards.'
                : nextStatus === 'published'
                  ? 'Card published live! Sign in with Google for permanent cloud backup.'
                  : 'Draft saved! Sign in with Google for permanent cloud backup.',
          cloudState === 'synced' ? 'success' : 'info',
        );
        navigate(`/dashboard/cards/${res.card.id}/edit`, { replace: true });
      } else {
        let res: { card: DigitalCard };
        try {
          res = await api.updateCard(card.id, payload);
        } catch (updateErr) {
          const errMsg = updateErr instanceof Error ? updateErr.message : '';
          if (errMsg.toLowerCase().includes('version conflict') || errMsg.includes('409')) {
            const latestList = await api.getMyCards().catch(() => ({ cards: [] as DigitalCard[] }));
            const latest = latestList.cards.find((c) => c.id === card.id);
            if (!latest) throw updateErr;
            res = await api.updateCard(card.id, { ...payload, expectedVersion: latest.version });
          } else {
            throw updateErr;
          }
        }
        saveCardLocalMirror(res.card, user?.email);
        let cloudState: 'synced' | 'partial' | 'no_cloud_auth' | 'failed' = 'no_cloud_auth';
        if (isCloudSyncActive()) {
          cloudState = await saveCardToCloud(res.card).catch((cloudErr) => {
            console.warn('Cloud card backup failed:', cloudErr);
            return 'failed' as const;
          });
        }
        setCard(res.card);
        localStorage.removeItem(draftStorageKey);
        notify(
          cloudState === 'synced'
            ? nextStatus === 'published'
              ? 'Card saved, published live & backed up with all images to cloud!'
              : 'Changes saved & backed up with all images to cloud!'
            : cloudState === 'partial'
              ? 'Card updated! Some images are still retrying cloud backup.'
              : cloudState === 'failed'
                ? 'Card updated! Cloud backup will retry automatically next time you open My Cards.'
                : nextStatus === 'published'
                  ? 'Card published live! Sign in with Google for permanent cloud backup.'
                  : 'Changes saved! Sign in with Google for permanent cloud backup.',
          cloudState === 'synced' ? 'success' : 'info',
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed. Please try again.';
      setPublishError(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const exportPayload = {
      title: card.title,
      slug: card.slug,
      templateId: card.templateId,
      language: card.language,
      profile: {
        fullName: card.profile.fullName,
        fullNameHi: card.profile.fullNameHi,
        jobTitle: card.profile.jobTitle,
        jobTitleHi: card.profile.jobTitleHi,
        bio: card.profile.bio,
        bioHi: card.profile.bioHi,
      },
      business: {
        businessName: card.business.businessName,
        businessNameHi: card.business.businessNameHi,
        tagline: card.business.tagline,
        category: card.business.category,
        address: card.business.address,
        addressHi: card.business.addressHi,
        businessHours: card.business.businessHours,
      },
      contact: card.contact,
      socialLinks: card.socialLinks,
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${card.slug || 'nesorx-card'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = sanitizeCardImportJson(text);
    if (res.ok === false) {
      notify(res.error, 'error');
      e.target.value = '';
      return;
    }
    const imported = res.data;
    commitChange((prev) => ({
      ...prev,
      title: imported.title,
      language: imported.language || prev.language,
      profile: { ...prev.profile, ...imported.profile },
      business: { ...prev.business, ...imported.business },
      contact: { ...prev.contact, ...imported.contact },
      socialLinks: imported.socialLinks.map((l) => ({
        id: l.id,
        platform: l.platform,
        label: l.label,
        url: l.url,
        visible: l.visible,
      })),
    }));
    notify('JSON imported & sanitized into Card Studio.', 'success');
    e.target.value = '';
  };

  const quality = useMemo(() => computeCardQualityScore(card), [card]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#4F46E5] border-t-transparent" />
      </div>
    );
  }

  return (
    <PageTransition>
      <div className="space-y-6">
        {/* Studio Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
          <div className="flex items-center gap-3">
            <Link
              to="/dashboard/cards"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 text-zinc-600 hover:text-zinc-900 dark:border-white/15 dark:text-zinc-300 dark:hover:text-white"
              aria-label="Back to My Cards"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold text-zinc-900 dark:text-white">
                  {isNew ? 'Create Digital Card' : card.title || 'Edit Card'}
                </h1>
                <span className="font-mono-data rounded-md bg-black/5 px-2 py-0.5 text-[11px] uppercase dark:bg-white/10">
                  {card.status}
                </span>
              </div>
              <p className="text-xs text-zinc-500">
                {lastAutosavedAt ? `Local draft autosaved at ${lastAutosavedAt}` : 'Live split-panel studio'}
                {!isNew && ` · v${card.version}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              aria-label="Undo change"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 text-zinc-600 disabled:opacity-40 dark:border-white/15 dark:text-zinc-300"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="Redo change"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 text-zinc-600 disabled:opacity-40 dark:border-white/15 dark:text-zinc-300"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-black/10 px-3 text-xs font-medium dark:border-white/15"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-black/10 px-3 text-xs font-medium dark:border-white/15"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import JSON</span>
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={handleImportJson}
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(false)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-black/15 px-3.5 text-xs font-semibold hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/5 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving…' : 'Save Draft'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>
                {saving
                  ? 'Publishing…'
                  : card.status === 'published'
                    ? 'Save & Update Live'
                    : 'Publish Card'}
              </span>
            </button>
          </div>
        </div>

        {/* Inline Publish Error Banner */}
        {publishError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-600 dark:text-red-300"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="font-medium break-words">{publishError}</span>
            </div>
            <button
              type="button"
              onClick={() => setPublishError('')}
              aria-label="Dismiss error"
              className="rounded-lg p-1 hover:bg-red-500/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Live Published Banner */}
        {!isNew && card.status === 'published' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="font-semibold">Your card is live at</span>
              <span className="font-mono-data truncate">/card/{card.slug}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const url = `${window.location.origin}/card/${card.slug}`;
                  void navigator.clipboard?.writeText(url);
                  notify('Live card link copied!', 'success');
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/30 px-2.5 font-semibold text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Link</span>
              </button>
              <Link
                to={`/card/${card.slug}`}
                target="_blank"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 font-semibold text-white hover:bg-emerald-500"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open Live</span>
              </Link>
            </div>
          </div>
        )}

        {/* Split Editor + Live Preview */}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left Editor Controls */}
          <div className="space-y-5 xl:col-span-7">
            {/* Quality Score Bar */}
            <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-white">
                  <Sparkles className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
                  Card Readiness Score
                </span>
                <span className="font-mono-data font-bold tabular-nums text-[#4F46E5] dark:text-[#818CF8]">
                  {quality.score}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                <div
                  className="h-full bg-[#4F46E5] transition-all duration-300"
                  style={{ width: `${quality.score}%` }}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {quality.checks.map((chk) => (
                  <span
                    key={chk.id}
                    title={chk.suggestion}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] ${
                      chk.passed
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'bg-black/5 text-zinc-500 dark:bg-white/5 dark:text-zinc-400'
                    }`}
                  >
                    {chk.passed && <Check className="h-3 w-3" />}
                    {chk.label}
                  </span>
                ))}
              </div>
            </div>

            {/* Card Type Selector: Business Card vs Personal Card */}
            <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                    Card Type
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Switch between a standard Business Card and a Personal Card.
                  </p>
                </div>
                {card.cardType === 'personal' && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5]/12 px-2.5 py-1 text-[11px] font-bold text-[#4F46E5] dark:text-[#818CF8]">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Personal Card
                  </span>
                )}
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    commitChange((p) => ({
                      ...p,
                      cardType: 'business',
                      slug: resolveCardTypeSlug(p.slug, 'business', p.profile.fullName || user?.fullName),
                    }));
                    if (activeTab === 'personal') setActiveTab('identity');
                  }}
                  className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                    (card.cardType || 'business') === 'business'
                      ? 'border-[#4F46E5] bg-[#4F46E5]/8'
                      : 'border-black/10 hover:bg-black/[0.03] dark:border-white/10 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      (card.cardType || 'business') === 'business'
                        ? 'bg-[#4F46E5] text-white'
                        : 'bg-black/5 text-zinc-500 dark:bg-white/10 dark:text-zinc-400'
                    }`}
                  >
                    <Briefcase className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold">Business Card</div>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Company profile, services, gallery, NFC CTA &amp; lead capture.
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    commitChange((p) => ({
                      ...p,
                      cardType: 'personal',
                      slug: resolveCardTypeSlug(p.slug, 'personal', p.profile.fullName || user?.fullName),
                      personalInfo: p.personalInfo || {
                        hideAllSensitive: false,
                        visibility: { ...DEFAULT_PERSONAL_VISIBILITY },
                        documents: [],
                      },
                    }));
                    setActiveTab('personal');
                  }}
                  className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                    card.cardType === 'personal'
                      ? 'border-[#4F46E5] bg-[#4F46E5]/8'
                      : 'border-black/10 hover:bg-black/[0.03] dark:border-white/10 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      card.cardType === 'personal'
                        ? 'bg-[#4F46E5] text-white'
                        : 'bg-black/5 text-zinc-500 dark:bg-white/10 dark:text-zinc-400'
                    }`}
                  >
                    <ShieldAlert className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold">Personal Card</div>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Aadhaar, Driving License, RC, Passport &amp; hide/PIN privacy controls. URL auto-adds <span className="font-mono-data font-semibold">-personal</span>.
                    </p>
                  </div>
                </button>
              </div>

              {/* Separate Paired Card Action (Business <-> Personal on same account) */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/10 bg-black/[0.02] px-3 py-2.5 text-[11px] dark:border-white/10 dark:bg-white/[0.03]">
                <span className="min-w-0 truncate text-zinc-600 dark:text-zinc-300">
                  Card URL:{' '}
                  <strong className="font-mono-data text-zinc-900 dark:text-white">
                    /card/
                    {card.cardType === 'personal'
                      ? ensurePersonalCardSlug(card.slug, card.profile.fullName || user?.fullName)
                      : normalizeSlug(card.slug || 'my-card')}
                  </strong>
                </span>
                {!isNew && (
                  <button
                    type="button"
                    disabled={pairingBusy}
                    onClick={handleOpenOrCreatePaired}
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-[#4F46E5]/40 bg-[#4F46E5]/10 px-2.5 text-[11px] font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#4F46E5] hover:text-white disabled:opacity-60"
                  >
                    <Plus className="h-3 w-3" />
                    {pairingBusy
                      ? 'Opening…'
                      : card.linkedCardId
                        ? card.cardType === 'personal'
                          ? 'Open Business Card'
                          : 'Open Personal Card'
                        : card.cardType === 'personal'
                          ? 'Create Separate Business Card'
                          : 'Create Separate Personal Card'}
                  </button>
                )}
              </div>
            </div>

            {/* Section Tabs */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-black/10 bg-white p-1.5 dark:border-white/10 dark:bg-[#111524]">
              {(
                [
                  { id: 'identity', label: 'Identity & Slug' },
                  ...(card.cardType === 'personal'
                    ? [{ id: 'personal' as const, label: 'Personal Card' }]
                    : []),
                  { id: 'contact', label: 'Contact & Social' },
                  { id: 'sections', label: 'Sections & Order' },
                  { id: 'design', label: `30 Templates & Theme` },
                  { id: 'agent', label: 'AI Agent' },
                  { id: 'versions', label: `Versions (${card.versions.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    activeTab === tab.id
                      ? 'bg-[#4F46E5] text-white'
                      : 'text-zinc-600 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/5'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Panels */}
            <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#111524]">
              {activeTab === 'identity' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="cs-title" className="block text-xs font-medium">
                        Internal Card Title
                      </label>
                      <input
                        id="cs-title"
                        type="text"
                        value={card.title}
                        onChange={(e) => commitChange((p) => ({ ...p, title: e.target.value }))}
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="cs-slug" className="block text-xs font-medium whitespace-nowrap">
                          Public URL Slug *
                        </label>
                        <button
                          type="button"
                          onClick={handleGenerateSlug}
                          className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline"
                        >
                          Auto Slug
                        </button>
                      </div>
                      <input
                        id="cs-slug"
                        type="text"
                        value={card.slug}
                        onChange={(e) => {
                          setPublishError('');
                          commitChange((p) => ({ ...p, slug: normalizeSlug(e.target.value) }));
                        }}
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 font-mono-data text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                      <p
                        className={`mt-1 text-[11px] ${
                          slugStatus.checking
                            ? 'text-zinc-400'
                            : slugStatus.available
                              ? 'text-emerald-500'
                              : 'text-red-500'
                        }`}
                      >
                        {slugStatus.checking
                          ? 'Checking availability…'
                          : slugStatus.available
                            ? `Available: /card/${
                                card.cardType === 'personal'
                                  ? ensurePersonalCardSlug(card.slug, card.profile.fullName || user?.fullName)
                                  : normalizeSlug(card.slug)
                              }${card.cardType === 'personal' ? ' (auto -personal)' : ''}`
                            : slugStatus.reason}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="cs-lang" className="block text-xs font-medium">
                        Card Display Language
                      </label>
                      <select
                        id="cs-lang"
                        value={card.language}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            language: e.target.value as 'en' | 'hi' | 'bilingual',
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#090B12]"
                      >
                        <option value="en">English Only</option>
                        <option value="hi">Hindi (हिन्दी)</option>
                        <option value="bilingual">Bilingual (EN + हिं Toggle)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="cs-cat" className="block text-xs font-medium">
                        Business Category
                      </label>
                      <select
                        id="cs-cat"
                        value={card.business.category}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            business: { ...p.business, category: e.target.value as IndustryCategory },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#090B12]"
                      >
                        {INDUSTRY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="cs-hours" className="block text-xs font-medium">
                        Business Hours
                      </label>
                      <input
                        id="cs-hours"
                        type="text"
                        value={card.business.businessHours || ''}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            business: { ...p.business, businessHours: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                  </div>

                  {/* Department & Custom NFC Landing Page Mode */}
                  <div className="rounded-2xl border border-black/10 bg-zinc-50 p-4 space-y-3 dark:border-white/10 dark:bg-white/[0.02]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-zinc-900 dark:text-white">
                          Department &amp; Smart NFC Landing Mode
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Choose what happens when someone taps your NFC card (WhatsApp, Google Review, Payment, Menu, Catalogue, or Booking).
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="cs-dept" className="block text-xs font-medium">
                          Department (Enterprise Directory)
                        </label>
                        <input
                          id="cs-dept"
                          type="text"
                          placeholder="e.g. Sales, Leadership, Support"
                          value={card.department || ''}
                          onChange={(e) =>
                            commitChange((p) => ({ ...p, department: e.target.value }))
                          }
                          className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
                        />
                      </div>
                      <div>
                        <label htmlFor="cs-nfc-mode" className="block text-xs font-medium">
                          NFC Landing Mode
                        </label>
                        <select
                          id="cs-nfc-mode"
                          value={card.nfcLanding?.mode || 'standard'}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              nfcLanding: {
                                ...(p.nfcLanding || { mode: 'standard' }),
                                mode: e.target.value as NfcLandingMode,
                              },
                            }))
                          }
                          className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#090B12]"
                        >
                          <option value="standard">Standard Digital Business Card</option>
                          <option value="whatsapp">NFC WhatsApp Direct CTA</option>
                          <option value="google_review">Google Review Tap CTA</option>
                          <option value="payment">UPI / Payment Redirection</option>
                          <option value="catalogue">Product Catalogue CTA</option>
                          <option value="appointment">Appointment Booking CTA</option>
                          <option value="menu">Restaurant Menu Stand CTA</option>
                        </select>
                      </div>
                    </div>

                    {card.nfcLanding?.mode && card.nfcLanding.mode !== 'standard' && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {card.nfcLanding.mode === 'google_review' && (
                          <div>
                            <label htmlFor="cs-nfc-review" className="block text-xs font-medium">
                              Google Review URL
                            </label>
                            <input
                              id="cs-nfc-review"
                              type="url"
                              placeholder="https://g.page/r/..."
                              value={card.nfcLanding.reviewUrl || ''}
                              onChange={(e) =>
                                commitChange((p) => ({
                                  ...p,
                                  nfcLanding: {
                                    ...(p.nfcLanding || { mode: 'google_review' }),
                                    reviewUrl: e.target.value,
                                  },
                                }))
                              }
                              className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
                            />
                          </div>
                        )}
                        {card.nfcLanding.mode === 'payment' && (
                          <div>
                            <label htmlFor="cs-nfc-pay" className="block text-xs font-medium">
                              Payment Link / UPI HTTPS URL
                            </label>
                            <input
                              id="cs-nfc-pay"
                              type="url"
                              placeholder="https://rzp.io/..."
                              value={card.nfcLanding.paymentUrl || ''}
                              onChange={(e) =>
                                commitChange((p) => ({
                                  ...p,
                                  nfcLanding: {
                                    ...(p.nfcLanding || { mode: 'payment' }),
                                    paymentUrl: e.target.value,
                                  },
                                }))
                              }
                              className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
                            />
                          </div>
                        )}
                        {card.nfcLanding.mode === 'menu' && (
                          <div>
                            <label htmlFor="cs-nfc-menu" className="block text-xs font-medium">
                              Digital Menu URL
                            </label>
                            <input
                              id="cs-nfc-menu"
                              type="url"
                              placeholder="https://yourmenu.in/..."
                              value={card.nfcLanding.menuUrl || ''}
                              onChange={(e) =>
                                commitChange((p) => ({
                                  ...p,
                                  nfcLanding: {
                                    ...(p.nfcLanding || { mode: 'menu' }),
                                    menuUrl: e.target.value,
                                  },
                                }))
                              }
                              className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
                            />
                          </div>
                        )}
                        {card.nfcLanding.mode === 'catalogue' && (
                          <div>
                            <label htmlFor="cs-nfc-cat" className="block text-xs font-medium">
                              Product Catalogue URL
                            </label>
                            <input
                              id="cs-nfc-cat"
                              type="url"
                              placeholder="https://yourstore.in/catalogue"
                              value={card.nfcLanding.catalogueUrl || ''}
                              onChange={(e) =>
                                commitChange((p) => ({
                                  ...p,
                                  nfcLanding: {
                                    ...(p.nfcLanding || { mode: 'catalogue' }),
                                    catalogueUrl: e.target.value,
                                  },
                                }))
                              }
                              className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
                            />
                          </div>
                        )}
                        <div>
                          <label htmlFor="cs-nfc-label" className="block text-xs font-medium">
                            Custom Button Label (Optional)
                          </label>
                          <input
                            id="cs-nfc-label"
                            type="text"
                            placeholder="e.g. Leave a 5-Star Review"
                            value={card.nfcLanding.ctaLabel || ''}
                            onChange={(e) =>
                              commitChange((p) => ({
                                ...p,
                                nfcLanding: {
                                  ...(p.nfcLanding || { mode: 'standard' }),
                                  ctaLabel: e.target.value,
                                },
                              }))
                            }
                            className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="cs-fullname" className="block text-xs font-medium">
                        Full Name (English) *
                      </label>
                      <input
                        id="cs-fullname"
                        type="text"
                        value={card.profile.fullName}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            profile: { ...p.profile, fullName: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="cs-fullname-hi" className="block text-xs font-medium">
                        Full Name (Hindi · Optional)
                      </label>
                      <input
                        id="cs-fullname-hi"
                        type="text"
                        value={card.profile.fullNameHi || ''}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            profile: { ...p.profile, fullNameHi: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="cs-job" className="block text-xs font-medium">
                        Designation / Role
                      </label>
                      <input
                        id="cs-job"
                        type="text"
                        value={card.profile.jobTitle}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            profile: { ...p.profile, jobTitle: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="cs-bizname" className="block text-xs font-medium">
                        Business / Brand Name
                      </label>
                      <input
                        id="cs-bizname"
                        type="text"
                        value={card.business.businessName}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            business: { ...p.business, businessName: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    {card.language !== 'en' && (
                      <>
                        <div>
                          <label htmlFor="cs-job-hi" className="block text-xs font-medium">
                            Designation (Hindi · पद)
                          </label>
                          <input
                            id="cs-job-hi"
                            type="text"
                            value={card.profile.jobTitleHi || ''}
                            onChange={(e) =>
                              commitChange((p) => ({
                                ...p,
                                profile: { ...p.profile, jobTitleHi: e.target.value },
                              }))
                            }
                            className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                          />
                        </div>
                        <div>
                          <label htmlFor="cs-bizname-hi" className="block text-xs font-medium">
                            Business Name (Hindi · व्यापार नाम)
                          </label>
                          <input
                            id="cs-bizname-hi"
                            type="text"
                            value={card.business.businessNameHi || ''}
                            onChange={(e) =>
                              commitChange((p) => ({
                                ...p,
                                business: { ...p.business, businessNameHi: e.target.value },
                              }))
                            }
                            className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  <div>
                    <label htmlFor="cs-tagline" className="block text-xs font-medium">
                      Brand Tagline (Optional)
                    </label>
                    <input
                      id="cs-tagline"
                      type="text"
                      placeholder="e.g. One Tap. One Scan. Complete Business Identity."
                      value={card.business.tagline || ''}
                      onChange={(e) =>
                        commitChange((p) => ({
                          ...p,
                          business: { ...p.business, tagline: e.target.value },
                        }))
                      }
                      className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="cs-bio" className="block text-xs font-medium">
                      Bio / About Summary
                    </label>
                    <textarea
                      id="cs-bio"
                      rows={3}
                      value={card.profile.bio}
                      onChange={(e) =>
                        commitChange((p) => ({
                          ...p,
                          profile: { ...p.profile, bio: e.target.value },
                        }))
                      }
                      className="mt-1.5 w-full rounded-xl border border-black/15 bg-transparent p-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                    />
                  </div>

                  {card.language !== 'en' && (
                    <div>
                      <label htmlFor="cs-bio-hi" className="block text-xs font-medium">
                        Bio / Summary (Hindi · हिन्दी विवरण)
                      </label>
                      <textarea
                        id="cs-bio-hi"
                        rows={2}
                        value={card.profile.bioHi || ''}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            profile: { ...p.profile, bioHi: e.target.value },
                          }))
                        }
                        className="mt-1.5 w-full rounded-xl border border-black/15 bg-transparent p-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                  )}

                  {/* AI Bio Analyzer & Writer */}
                  <AiBioAssistant
                    card={card}
                    notify={notify}
                    onApplyBio={(bio, bioHi) =>
                      commitChange((p) => ({
                        ...p,
                        profile: {
                          ...p.profile,
                          bio,
                          ...(bioHi ? { bioHi } : {}),
                        },
                      }))
                    }
                    onApplyTagline={(tagline) =>
                      commitChange((p) => ({
                        ...p,
                        business: { ...p.business, tagline },
                      }))
                    }
                    onApplyJobTitle={(jobTitle) =>
                      commitChange((p) => ({
                        ...p,
                        profile: { ...p.profile, jobTitle },
                      }))
                    }
                  />

                  {/* Image Uploads */}
                  <div className="space-y-2 border-t border-black/10 pt-4 dark:border-white/10">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {(
                        [
                          {
                            field: 'profileImage',
                            label: 'Profile Photo',
                            current: card.profile.profileImage,
                          },
                          {
                            field: 'coverImage',
                            label: 'Cover Banner',
                            current: card.profile.coverImage,
                          },
                          {
                            field: 'businessLogo',
                            label: 'Business Logo',
                            current: card.business.businessLogo,
                          },
                        ] as const
                      ).map((item) => (
                        <div
                          key={item.field}
                          className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-black/20 px-3 py-2.5 dark:border-white/20"
                        >
                          <label className="flex flex-1 cursor-pointer items-center gap-2 text-xs font-medium hover:text-[#4F46E5] dark:hover:text-[#818CF8]">
                            {item.current ? (
                              <img
                                src={item.current}
                                alt={item.label}
                                className="h-6 w-6 rounded object-cover"
                              />
                            ) : (
                              <ImageIcon className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
                            )}
                            <span className="truncate">{item.current ? `Replace ${item.label}` : `Upload ${item.label}`}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/avif"
                              className="hidden"
                              onChange={(e) => {
                                void handleImageUpload(e, item.field);
                              }}
                            />
                          </label>
                          {item.current && (
                            <button
                              type="button"
                              aria-label={`Clear ${item.label}`}
                              onClick={() =>
                                commitChange((prev) =>
                                  item.field === 'businessLogo'
                                    ? { ...prev, business: { ...prev.business, businessLogo: '' } }
                                    : { ...prev, profile: { ...prev.profile, [item.field]: '' } },
                                )
                              }
                              className="rounded-md p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Supports JPG, PNG, WEBP, or AVIF photos up to 25 MB (large photos are automatically optimized for fast loading).
                    </p>
                  </div>
                </div>
              )}

              {activeTab === 'contact' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="cs-phone" className="block text-xs font-medium">
                        Phone Number
                      </label>
                      <input
                        id="cs-phone"
                        type="tel"
                        value={card.contact.phone}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            contact: { ...p.contact, phone: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="cs-wa" className="block text-xs font-medium">
                        WhatsApp Number
                      </label>
                      <input
                        id="cs-wa"
                        type="tel"
                        value={card.contact.whatsapp}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            contact: { ...p.contact, whatsapp: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="cs-email" className="block text-xs font-medium">
                        Business Email
                      </label>
                      <input
                        id="cs-email"
                        type="email"
                        value={card.contact.email}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            contact: { ...p.contact, email: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="cs-web" className="block text-xs font-medium">
                        Website URL
                      </label>
                      <input
                        id="cs-web"
                        type="url"
                        placeholder="https://example.com"
                        value={card.contact.website || ''}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            contact: { ...p.contact, website: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="cs-addr" className="block text-xs font-medium">
                        Office / Store Address
                      </label>
                      <input
                        id="cs-addr"
                        type="text"
                        value={card.business.address}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            business: { ...p.business, address: e.target.value },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    {card.language !== 'en' && (
                      <div>
                        <label htmlFor="cs-addr-hi" className="block text-xs font-medium">
                          Office / Store Address (Hindi · पता)
                        </label>
                        <input
                          id="cs-addr-hi"
                          type="text"
                          value={card.business.addressHi || ''}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              business: { ...p.business, addressHi: e.target.value },
                            }))
                          }
                          className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                        />
                      </div>
                    )}
                  </div>

                  {/* Google Review, Paytm / UPI & Main Business Links */}
                  <div className="space-y-4 rounded-2xl border border-black/10 bg-zinc-50/70 p-4 dark:border-white/10 dark:bg-white/[0.02]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
                          Google Review, Paytm / UPI &amp; Main Business Links
                        </h2>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          Add your Google Review page, Paytm/UPI payment link, Maps location, store, booking, catalogue, or menu. Empty fields stay hidden on your card.
                        </p>
                      </div>
                      <span className="font-mono-data rounded-md bg-black/5 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                        {[
                          card.contact.googleReviewUrl,
                          card.contact.paytmLink,
                          card.contact.upiId,
                          card.contact.googleMapsUrl,
                          card.contact.storeUrl,
                          card.contact.bookingUrl,
                          card.contact.catalogueUrl,
                          card.contact.menuUrl,
                        ].filter((v) => Boolean(v?.trim())).length}{' '}
                        active
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      {/* Google Review Page */}
                      <div>
                        <label
                          htmlFor="cs-google-review"
                          className="flex items-center gap-1.5 text-xs font-medium"
                        >
                          <Star className="h-3.5 w-3.5 text-amber-500" />
                          <span>Google Review Page Link</span>
                        </label>
                        <input
                          id="cs-google-review"
                          type="url"
                          placeholder="https://g.page/r/.../review"
                          value={card.contact.googleReviewUrl || ''}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              contact: { ...p.contact, googleReviewUrl: e.target.value },
                            }))
                          }
                          className={`mt-1.5 h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:bg-[#090B12] ${
                            !card.contact.googleReviewUrl || validateSafeUrl(card.contact.googleReviewUrl)
                              ? 'border-black/15 dark:border-white/15'
                              : 'border-red-500'
                          }`}
                        />
                        {card.contact.googleReviewUrl && !validateSafeUrl(card.contact.googleReviewUrl) && (
                          <p className="mt-1 text-[11px] text-red-500">Enter a valid http/https Google Review URL.</p>
                        )}
                      </div>

                      {/* Paytm / Payment Link */}
                      <div>
                        <label
                          htmlFor="cs-paytm-link"
                          className="flex items-center gap-1.5 text-xs font-medium"
                        >
                          <IndianRupee className="h-3.5 w-3.5 text-sky-500" />
                          <span>Paytm / Payment Link</span>
                        </label>
                        <input
                          id="cs-paytm-link"
                          type="text"
                          placeholder="https://paytm.me/... or upi://pay?pa=..."
                          value={card.contact.paytmLink || ''}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              contact: { ...p.contact, paytmLink: e.target.value },
                            }))
                          }
                          className={`mt-1.5 h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:bg-[#090B12] ${
                            !card.contact.paytmLink || validatePaymentUrl(card.contact.paytmLink)
                              ? 'border-black/15 dark:border-white/15'
                              : 'border-red-500'
                          }`}
                        />
                        {card.contact.paytmLink && !validatePaymentUrl(card.contact.paytmLink) && (
                          <p className="mt-1 text-[11px] text-red-500">Enter a valid Paytm https link or upi://pay URL.</p>
                        )}
                      </div>

                      {/* UPI ID */}
                      <div>
                        <label
                          htmlFor="cs-upi-id"
                          className="flex items-center gap-1.5 text-xs font-medium"
                        >
                          <IndianRupee className="h-3.5 w-3.5 text-sky-500" />
                          <span>UPI ID (Paytm / PhonePe / GPay)</span>
                        </label>
                        <input
                          id="cs-upi-id"
                          type="text"
                          placeholder="yourbusiness@paytm"
                          value={card.contact.upiId || ''}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              contact: { ...p.contact, upiId: e.target.value },
                            }))
                          }
                          className={`mt-1.5 h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:bg-[#090B12] ${
                            !card.contact.upiId || isValidUpiId(card.contact.upiId)
                              ? 'border-black/15 dark:border-white/15'
                              : 'border-red-500'
                          }`}
                        />
                        {card.contact.upiId && !isValidUpiId(card.contact.upiId) ? (
                          <p className="mt-1 text-[11px] text-red-500">Format example: name@paytm or shop@okaxis</p>
                        ) : (
                          <p className="mt-1 text-[11px] text-zinc-500">Shows a 1-tap Pay button and Copy UPI button.</p>
                        )}
                      </div>

                      {/* Google Maps Location */}
                      <div>
                        <label
                          htmlFor="cs-google-maps"
                          className="flex items-center gap-1.5 text-xs font-medium"
                        >
                          <MapPin className="h-3.5 w-3.5 text-emerald-500" />
                          <span>Google Maps / Location Link</span>
                        </label>
                        <input
                          id="cs-google-maps"
                          type="url"
                          placeholder="https://maps.app.goo.gl/..."
                          value={card.contact.googleMapsUrl || ''}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              contact: { ...p.contact, googleMapsUrl: e.target.value },
                            }))
                          }
                          className={`mt-1.5 h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:bg-[#090B12] ${
                            !card.contact.googleMapsUrl || validateSafeUrl(card.contact.googleMapsUrl)
                              ? 'border-black/15 dark:border-white/15'
                              : 'border-red-500'
                          }`}
                        />
                      </div>

                      {/* Online Store / Order Link */}
                      <div>
                        <label
                          htmlFor="cs-store-url"
                          className="flex items-center gap-1.5 text-xs font-medium"
                        >
                          <ShoppingBag className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                          <span>Online Store / Order Link</span>
                        </label>
                        <input
                          id="cs-store-url"
                          type="url"
                          placeholder="https://yourstore.com"
                          value={card.contact.storeUrl || ''}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              contact: { ...p.contact, storeUrl: e.target.value },
                            }))
                          }
                          className={`mt-1.5 h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:bg-[#090B12] ${
                            !card.contact.storeUrl || validateSafeUrl(card.contact.storeUrl)
                              ? 'border-black/15 dark:border-white/15'
                              : 'border-red-500'
                          }`}
                        />
                      </div>

                      {/* Appointment / Booking Link */}
                      <div>
                        <label
                          htmlFor="cs-booking-url"
                          className="flex items-center gap-1.5 text-xs font-medium"
                        >
                          <Calendar className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                          <span>Appointment / Booking Link</span>
                        </label>
                        <input
                          id="cs-booking-url"
                          type="url"
                          placeholder="https://calendly.com/... or https://cal.com/..."
                          value={card.contact.bookingUrl || ''}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              contact: { ...p.contact, bookingUrl: e.target.value },
                            }))
                          }
                          className={`mt-1.5 h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:bg-[#090B12] ${
                            !card.contact.bookingUrl || validateSafeUrl(card.contact.bookingUrl)
                              ? 'border-black/15 dark:border-white/15'
                              : 'border-red-500'
                          }`}
                        />
                      </div>

                      {/* Product Catalogue / Brochure */}
                      <div>
                        <label
                          htmlFor="cs-catalogue-url"
                          className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
                        >
                          <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]" />
                          <span>Catalogue / Brochure Link</span>
                        </label>
                        <input
                          id="cs-catalogue-url"
                          type="url"
                          placeholder="https://drive.google.com/... or PDF link"
                          value={card.contact.catalogueUrl || ''}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              contact: { ...p.contact, catalogueUrl: e.target.value },
                            }))
                          }
                          className={`mt-1.5 h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:bg-[#090B12] ${
                            !card.contact.catalogueUrl || validateSafeUrl(card.contact.catalogueUrl)
                              ? 'border-black/15 dark:border-white/15'
                              : 'border-red-500'
                          }`}
                        />
                      </div>

                      {/* Digital Menu / Price List */}
                      <div>
                        <label
                          htmlFor="cs-menu-url"
                          className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
                        >
                          <UtensilsCrossed className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]" />
                          <span>Digital Menu / Price List</span>
                        </label>
                        <input
                          id="cs-menu-url"
                          type="url"
                          placeholder="https://yourbusiness.com/menu"
                          value={card.contact.menuUrl || ''}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              contact: { ...p.contact, menuUrl: e.target.value },
                            }))
                          }
                          className={`mt-1.5 h-10 w-full rounded-xl border bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:bg-[#090B12] ${
                            !card.contact.menuUrl || validateSafeUrl(card.contact.menuUrl)
                              ? 'border-black/15 dark:border-white/15'
                              : 'border-red-500'
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Social Links Builder */}
                  <div className="border-t border-black/10 pt-4 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        Social Links &amp; Other Links
                      </h2>
                      <button
                        type="button"
                        onClick={() =>
                          commitChange((p) => ({
                            ...p,
                            socialLinks: [
                              ...p.socialLinks,
                              {
                                id: `soc_${Date.now()}`,
                                platform: 'linkedin',
                                label: 'LinkedIn',
                                url: '',
                                visible: true,
                              } as SocialLink,
                            ],
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#4F46E5]/10 px-2.5 py-1.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Link
                      </button>
                    </div>

                    {/* Quick-add buttons for common platforms */}
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {(
                        [
                          { platform: 'instagram', label: 'Instagram' },
                          { platform: 'youtube', label: 'YouTube' },
                          { platform: 'facebook', label: 'Facebook' },
                          { platform: 'linkedin', label: 'LinkedIn' },
                          { platform: 'telegram', label: 'Telegram' },
                          { platform: 'x', label: 'X' },
                          { platform: 'website', label: 'Custom Link' },
                        ] as { platform: SocialPlatform; label: string }[]
                      ).map((preset) => (
                        <button
                          key={preset.platform}
                          type="button"
                          onClick={() =>
                            commitChange((p) => ({
                              ...p,
                              socialLinks: [
                                ...p.socialLinks,
                                {
                                  id: `soc_${Date.now()}_${preset.platform}`,
                                  platform: preset.platform,
                                  label: preset.label,
                                  url: '',
                                  visible: true,
                                } as SocialLink,
                              ],
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-black/10 px-2 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:border-[#4F46E5]/50 hover:text-[#4F46E5] dark:hover:text-[#818CF8] dark:border-white/10 dark:text-zinc-300"
                        >
                          <Plus className="h-3 w-3" /> {preset.label}
                        </button>
                      ))}
                    </div>

                    <div className="mt-3 space-y-2.5">
                      {card.socialLinks.map((link, idx) => {
                        const urlValid = !link.url || validateSafeUrl(link.url);
                        return (
                          <div
                            key={link.id}
                            className="grid grid-cols-1 gap-2 rounded-xl border border-black/10 p-3 sm:grid-cols-12 dark:border-white/10"
                          >
                            <select
                              aria-label="Social platform"
                              value={link.platform}
                              onChange={(e) => {
                                const val = e.target.value as SocialPlatform;
                                commitChange((p) => ({
                                  ...p,
                                  socialLinks: p.socialLinks.map((item, i) =>
                                    i === idx ? { ...item, platform: val } : item,
                                  ),
                                }));
                              }}
                              className="h-9 rounded-lg border border-black/15 bg-white px-2 text-xs sm:col-span-3 dark:border-white/15 dark:bg-[#090B12]"
                            >
                              {SOCIAL_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              placeholder="Label"
                              value={link.label}
                              onChange={(e) =>
                                commitChange((p) => ({
                                  ...p,
                                  socialLinks: p.socialLinks.map((item, i) =>
                                    i === idx ? { ...item, label: e.target.value } : item,
                                  ),
                                }))
                              }
                              className="h-9 rounded-lg border border-black/15 bg-transparent px-2.5 text-xs sm:col-span-3 dark:border-white/15"
                            />
                            <input
                              type="url"
                              placeholder="https://..."
                              value={link.url}
                              onChange={(e) =>
                                commitChange((p) => ({
                                  ...p,
                                  socialLinks: p.socialLinks.map((item, i) =>
                                    i === idx ? { ...item, url: e.target.value } : item,
                                  ),
                                }))
                              }
                              className={`h-9 rounded-lg border bg-transparent px-2.5 text-xs sm:col-span-5 ${
                                urlValid ? 'border-black/15 dark:border-white/15' : 'border-red-500'
                              }`}
                            />
                            <button
                              type="button"
                              aria-label={`Remove ${link.label || 'social link'}`}
                              onClick={() =>
                                commitChange((p) => ({
                                  ...p,
                                  socialLinks: p.socialLinks.filter((_, i) => i !== idx),
                                }))
                              }
                              className="inline-flex h-9 items-center justify-center rounded-lg text-zinc-400 hover:text-red-500 sm:col-span-1"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'sections' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-zinc-500">
                      Drag handle or use arrows to reorder sections shown on your digital card.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        commitChange((p) => ({
                          ...p,
                          sections: [
                            ...p.sections,
                            {
                              id: `sec_${Date.now()}`,
                              type: 'custom',
                              title: 'New Section',
                              content: 'Add details here.',
                              visible: true,
                            } as CardSection,
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[#4F46E5] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Section
                    </button>
                  </div>

                  {card.sections.length === 0 && (
                    <p className="rounded-xl border border-dashed border-black/15 p-6 text-center text-xs text-zinc-500 dark:border-white/15">
                      No custom sections added yet.
                    </p>
                  )}

                  {card.sections.map((sec, idx) => (
                    <div
                      key={sec.id}
                      draggable
                      onDragStart={() => setDraggedSectionIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleSectionDrop(idx, e)}
                      className="space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/10"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <GripVertical className="h-4 w-4 cursor-grab text-zinc-400" />
                          <input
                            type="text"
                            value={sec.title}
                            onChange={(e) =>
                              commitChange((p) => ({
                                ...p,
                                sections: p.sections.map((item, i) =>
                                  i === idx ? { ...item, title: e.target.value } : item,
                                ),
                              }))
                            }
                            className="h-8 rounded-lg border border-black/15 bg-transparent px-2.5 text-xs font-semibold dark:border-white/15"
                          />
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Move section up"
                            onClick={() => handleMoveSection(idx, -1)}
                            disabled={idx === 0}
                            className="rounded-md p-1.5 text-zinc-500 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/5"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Move section down"
                            onClick={() => handleMoveSection(idx, 1)}
                            disabled={idx === card.sections.length - 1}
                            className="rounded-md p-1.5 text-zinc-500 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/5"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              commitChange((p) => ({
                                ...p,
                                sections: p.sections.map((item, i) =>
                                  i === idx ? { ...item, visible: !item.visible } : item,
                                ),
                              }))
                            }
                            className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                              sec.visible ? 'bg-emerald-500/10 text-emerald-500' : 'bg-zinc-500/10 text-zinc-400'
                            }`}
                          >
                            {sec.visible ? 'Visible' : 'Hidden'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${sec.title}`}
                            onClick={() =>
                              commitChange((p) => ({
                                ...p,
                                sections: p.sections.filter((_, i) => i !== idx),
                              }))
                            }
                            className="rounded-md p-1.5 text-zinc-400 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={sec.content}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            sections: p.sections.map((item, i) =>
                              i === idx ? { ...item, content: e.target.value } : item,
                            ),
                          }))
                        }
                        className="w-full rounded-lg border border-black/15 bg-transparent p-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'design' && (() => {
                const filteredTemplates =
                  templateTierFilter === 'all'
                    ? CARD_TEMPLATES
                    : CARD_TEMPLATES.filter((t) => t.requiredPlan === templateTierFilter);
                const selectedTemplate = CARD_TEMPLATES.find((t) => t.id === card.templateId);
                const selectedLocked =
                  selectedTemplate && !canAccessPlanTier(effectivePlan, selectedTemplate.requiredPlan);

                const tierBadgeClass = (tier: PlanId) => {
                  switch (tier) {
                    case 'premium':
                      return 'bg-amber-500/15 text-amber-600 dark:text-amber-400';
                    case 'business':
                      return 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400';
                    case 'pro':
                      return 'bg-[#4F46E5]/15 text-[#4F46E5] dark:text-[#818CF8]';
                    default:
                      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400';
                  }
                };

                return (
                <div className="space-y-6">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        Choose from {CARD_TEMPLATES.length} Interactive Card Templates
                      </h2>
                      <span className="font-mono-data text-[11px] text-zinc-500">
                        Your plan: <strong className="capitalize text-zinc-900 dark:text-white">{effectivePlan}</strong>
                      </span>
                    </div>

                    {/* Tier Filter Pills */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'all', label: `All (${CARD_TEMPLATES.length})` },
                          { id: 'free', label: `Free (${CARD_TEMPLATES.filter((t) => t.requiredPlan === 'free').length})` },
                          { id: 'pro', label: `Pro (${CARD_TEMPLATES.filter((t) => t.requiredPlan === 'pro').length})` },
                          { id: 'business', label: `Business (${CARD_TEMPLATES.filter((t) => t.requiredPlan === 'business').length})` },
                          { id: 'premium', label: `Premium (${CARD_TEMPLATES.filter((t) => t.requiredPlan === 'premium').length})` },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setTemplateTierFilter(f.id)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            templateTierFilter === f.id
                              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                              : 'border border-black/10 text-zinc-600 hover:border-black/25 dark:border-white/10 dark:text-zinc-400 dark:hover:border-white/25'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {selectedLocked && selectedTemplate && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#4F46E5]/30 bg-[#4F46E5]/10 p-3 text-xs">
                        <div className="flex items-center gap-2 text-zinc-800 dark:text-zinc-100">
                          <Lock className="h-4 w-4 shrink-0 text-[#4F46E5] dark:text-[#818CF8]" />
                          <span>
                            Previewing <strong className="font-semibold">{selectedTemplate.name}</strong> ({selectedTemplate.requiredPlan.toUpperCase()} tier). Start a 2-day free trial to unlock it.
                          </span>
                        </div>
                        <Link
                          to={`/dashboard/subscription?plan=${selectedTemplate.requiredPlan}`}
                          className="shrink-0 rounded-lg bg-[#4F46E5] px-3 py-1.5 font-semibold text-white hover:bg-[#4338CA]"
                        >
                          Start 2-Day Free Trial
                        </Link>
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {filteredTemplates.map((tpl) => {
                        const selected = card.templateId === tpl.id;
                        const locked = !canAccessPlanTier(effectivePlan, tpl.requiredPlan);
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => handleApplyTemplate(tpl.id)}
                            className={`rounded-xl border p-3 text-left transition-all ${
                              selected
                                ? 'border-[#4F46E5] bg-[#4F46E5]/10'
                                : 'border-black/10 hover:border-black/25 dark:border-white/10 dark:hover:border-white/25'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                                {tpl.name}
                              </span>
                              <span
                                className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
                                style={{ backgroundColor: tpl.defaults.accentColor }}
                              />
                            </div>
                            <div className="mt-1.5 flex items-center justify-between gap-2">
                              <span className="text-[11px] capitalize text-zinc-500">
                                {tpl.layoutMode}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${tierBadgeClass(tpl.requiredPlan)}`}
                              >
                                {locked && <Lock className="h-2.5 w-2.5" />}
                                {tpl.requiredPlan}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Color & Shape Customization */}
                  <div className="grid grid-cols-2 gap-4 border-t border-black/10 pt-5 sm:grid-cols-4 dark:border-white/10">
                    {(
                      [
                        { key: 'backgroundColor', label: 'Background' },
                        { key: 'surfaceColor', label: 'Surface' },
                        { key: 'textColor', label: 'Text' },
                        { key: 'accentColor', label: 'Accent' },
                      ] as const
                    ).map((c) => (
                      <label key={c.key} className="block text-xs font-medium">
                        {c.label}
                        <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-black/15 px-2.5 py-1.5 dark:border-white/15">
                          <input
                            type="color"
                            value={card.theme[c.key]}
                            onChange={(e) =>
                              commitChange((p) => ({
                                ...p,
                                theme: { ...p.theme, [c.key]: e.target.value },
                              }))
                            }
                            className="h-6 w-6 cursor-pointer border-0 bg-transparent"
                          />
                          <span className="font-mono-data text-[11px]">{card.theme[c.key]}</span>
                        </div>
                      </label>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="cs-radius" className="block text-xs font-medium">
                        Corner Radius
                      </label>
                      <select
                        id="cs-radius"
                        value={card.theme.borderRadius}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            theme: {
                              ...p.theme,
                              borderRadius: e.target.value as 'sm' | 'md' | 'lg' | 'xl',
                            },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#090B12]"
                      >
                        <option value="sm">Sharp (sm)</option>
                        <option value="md">Medium (md)</option>
                        <option value="lg">Rounded (lg)</option>
                        <option value="xl">Pill Soft (xl)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="cs-btnstyle" className="block text-xs font-medium">
                        Primary CTA Style
                      </label>
                      <select
                        id="cs-btnstyle"
                        value={card.theme.buttonStyle}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            theme: {
                              ...p.theme,
                              buttonStyle: e.target.value as 'solid' | 'outline' | 'glass',
                            },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#090B12]"
                      >
                        <option value="solid">Solid Accent</option>
                        <option value="outline">Outline</option>
                        <option value="glass">Frosted Glass</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="cs-fontscale" className="block text-xs font-medium">
                        Typography Scale
                      </label>
                      <select
                        id="cs-fontscale"
                        value={card.theme.fontScale}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            theme: {
                              ...p.theme,
                              fontScale: e.target.value as 'compact' | 'standard' | 'editorial',
                            },
                          }))
                        }
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#090B12]"
                      >
                        <option value="compact">Compact</option>
                        <option value="standard">Standard</option>
                        <option value="editorial">Editorial Large</option>
                      </select>
                    </div>
                  </div>
                </div>
                );
              })()}

              {activeTab === 'agent' && (() => {
                const ent = PLAN_ENTITLEMENTS[effectivePlan];
                const agent: CardAgentConfig = card.agentConfig || {
                  enabled: true,
                  agentName: '',
                  greeting: '',
                  greetingHi: '',
                  tone: 'friendly',
                  goal: 'support',
                  customInstructions: '',
                  leadCaptureEnabled: false,
                  bookingUrl: '',
                  quickReplies: [],
                };
                const updateAgent = (patch: Partial<CardAgentConfig>) => {
                  commitChange((prev) => ({
                    ...prev,
                    agentConfig: {
                      enabled: true,
                      tone: 'friendly',
                      goal: 'support',
                      ...(prev.agentConfig || {}),
                      ...patch,
                    },
                  }));
                };

                return (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-zinc-50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#4F46E5]/15 text-[#4F46E5] dark:text-[#818CF8]">
                          <Bot className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                              Personal Card AI Agent
                            </h2>
                            <span className="rounded bg-[#4F46E5]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#4F46E5] dark:text-[#818CF8]">
                              {ent.aiAgentLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                            Strictly answers visitors about your card, services, hours, and booking links.
                          </p>
                        </div>
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                        <input
                          type="checkbox"
                          checked={agent.enabled !== false}
                          onChange={(e) => updateAgent({ enabled: e.target.checked })}
                          className="h-4 w-4 accent-[#4F46E5]"
                        />
                        <span>{agent.enabled !== false ? 'Enabled' : 'Disabled'}</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="ag-name" className="block text-xs font-medium">
                          Agent Name
                        </label>
                        <input
                          id="ag-name"
                          type="text"
                          maxLength={60}
                          placeholder={`e.g. Maya — ${card.business.businessName || 'Sales'} Agent`}
                          value={agent.agentName || ''}
                          onChange={(e) => updateAgent({ agentName: e.target.value })}
                          className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                        />
                      </div>

                      <div>
                        <label htmlFor="ag-tone" className="block text-xs font-medium">
                          Conversation Tone
                        </label>
                        <select
                          id="ag-tone"
                          value={agent.tone || 'friendly'}
                          onChange={(e) => updateAgent({ tone: e.target.value as AgentTone })}
                          className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
                        >
                          <option value="friendly">Friendly & Helpful</option>
                          <option value="professional">Professional & Crisp</option>
                          <option value="sales">Sales-Focused Closer</option>
                          <option value="luxury">Luxury Concierge</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-medium">Primary Agent Goal</span>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {(
                          [
                            { id: 'support', label: 'Support Q&A', desc: 'Answer FAQs' },
                            { id: 'lead_capture', label: 'Lead Capture', desc: 'Collect callbacks' },
                            { id: 'booking', label: 'Booking', desc: 'Guide to calendar' },
                            { id: 'sales', label: 'Sales Closer', desc: 'Convert buyers' },
                          ] as Array<{ id: AgentGoal; label: string; desc: string }>
                        ).map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => updateAgent({ goal: g.id })}
                            className={`rounded-xl border p-2.5 text-left transition-all ${
                              (agent.goal || 'support') === g.id
                                ? 'border-[#4F46E5] bg-[#4F46E5]/10'
                                : 'border-black/10 hover:border-black/25 dark:border-white/10 dark:hover:border-white/25'
                            }`}
                          >
                            <p className="text-xs font-bold text-zinc-900 dark:text-white">{g.label}</p>
                            <p className="mt-0.5 text-[11px] text-zinc-500">{g.desc}</p>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="ag-greeting" className="block text-xs font-medium">
                          Custom Greeting (English)
                        </label>
                        <textarea
                          id="ag-greeting"
                          rows={2}
                          maxLength={240}
                          placeholder={`Hi! I am your virtual assistant for ${card.business.businessName || card.profile.fullName || 'this business'}. How can I help?`}
                          value={agent.greeting || ''}
                          onChange={(e) => updateAgent({ greeting: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-black/15 bg-transparent p-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                        />
                      </div>
                      <div>
                        <label htmlFor="ag-greeting-hi" className="block text-xs font-medium">
                          Custom Greeting (Hindi — Optional)
                        </label>
                        <textarea
                          id="ag-greeting-hi"
                          rows={2}
                          maxLength={240}
                          placeholder="नमस्ते! सेवाओं, कीमतों या बुकिंग के बारे में मुझसे पूछें।"
                          value={agent.greetingHi || ''}
                          onChange={(e) => updateAgent({ greetingHi: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-black/15 bg-transparent p-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="ag-prompts" className="block text-xs font-medium">
                        Quick Reply Prompts (comma-separated, up to 4)
                      </label>
                      <input
                        id="ag-prompts"
                        type="text"
                        placeholder="Share pricing, Book a demo, Office hours, Best package?"
                        value={quickRepliesText}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setQuickRepliesText(raw);
                          const parsed = raw
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .slice(0, 4);
                          updateAgent({ quickReplies: parsed });
                        }}
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>

                    {/* Pro+ Booking & Lead Capture */}
                    <div className="space-y-4 rounded-xl border border-black/10 p-4 dark:border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-900 dark:text-white">
                          Lead Capture & Booking Actions
                        </span>
                        {!ent.leadCaptureAgent && (
                          <Link
                            to="/dashboard/subscription?plan=pro"
                            className="inline-flex items-center gap-1 rounded bg-[#4F46E5]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#4F46E5]/25"
                          >
                            <Lock className="h-2.5 w-2.5" /> Pro+ · Try 2 Days Free
                          </Link>
                        )}
                      </div>

                      <label className="flex items-start gap-2.5 text-xs">
                        <input
                          type="checkbox"
                          checked={Boolean(agent.leadCaptureEnabled)}
                          disabled={!ent.leadCaptureAgent}
                          onChange={(e) => updateAgent({ leadCaptureEnabled: e.target.checked })}
                          className="mt-0.5 h-4 w-4 accent-[#4F46E5] disabled:opacity-50"
                        />
                        <span className={!ent.leadCaptureAgent ? 'opacity-60' : ''}>
                          <strong className="block text-zinc-900 dark:text-white">
                            In-Chat Callback / Lead Capture Form
                          </strong>
                          Adds a quick &ldquo;Request Callback&rdquo; form beside your AI Agent that delivers leads straight to your Dashboard Messages inbox.
                        </span>
                      </label>

                      <div>
                        <label htmlFor="ag-booking" className="block text-xs font-medium">
                          Booking / Calendar URL (Calendly, Cal.com, WhatsApp link)
                        </label>
                        <input
                          id="ag-booking"
                          type="url"
                          disabled={!ent.customBookingLink}
                          placeholder="https://cal.com/your-name/demo"
                          value={agent.bookingUrl || ''}
                          onChange={(e) => updateAgent({ bookingUrl: e.target.value })}
                          className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-xs outline-none focus:border-[#4F46E5] disabled:opacity-50 dark:border-white/15"
                        />
                      </div>
                    </div>

                    {/* Business / Premium Custom Rules */}
                    <div className="space-y-3 rounded-xl border border-black/10 p-4 dark:border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-900 dark:text-white">
                          Custom Agent Instructions & Special Offers
                        </span>
                        {!ent.customAgentInstructions && (
                          <Link
                            to="/dashboard/subscription?plan=business"
                            className="inline-flex items-center gap-1 rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-600 hover:bg-indigo-500/25 dark:text-indigo-400"
                          >
                            <Lock className="h-2.5 w-2.5" /> Business+ · Try 2 Days Free
                          </Link>
                        )}
                      </div>
                      <textarea
                        rows={3}
                        maxLength={600}
                        disabled={!ent.customAgentInstructions}
                        placeholder="e.g. Offer 10% off first consultation, mention same-day Delhi delivery, or always ask visitors for their preferred call time."
                        value={agent.customInstructions || ''}
                        onChange={(e) => updateAgent({ customInstructions: e.target.value })}
                        className="w-full rounded-xl border border-black/15 bg-transparent p-2.5 text-xs outline-none focus:border-[#4F46E5] disabled:opacity-50 dark:border-white/15"
                      />
                      <p className="text-[11px] text-zinc-500">
                        Remember to click <strong className="text-zinc-800 dark:text-zinc-200">Save Changes</strong> or <strong className="text-zinc-800 dark:text-zinc-200">Publish Live</strong> at the top so visitors see your updated agent.
                      </p>
                    </div>
                  </div>
                );
              })()}

              {activeTab === 'personal' && (
                <PersonalInfoEditor
                  personalInfo={card.personalInfo}
                  onChange={(nextPersonal) =>
                    commitChange((p) => ({
                      ...p,
                      cardType: 'personal',
                      personalInfo: nextPersonal,
                    }))
                  }
                  notify={notify}
                />
              )}

              {activeTab === 'versions' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-zinc-500">
                    <History className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
                    <span>Up to 10 previous saved versions are retained automatically on each save.</span>
                  </div>
                  {card.versions.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-black/15 p-6 text-center text-xs text-zinc-500 dark:border-white/15">
                      Save changes to this card to record restore snapshots.
                    </p>
                  ) : (
                    card.versions.map((ver) => (
                      <div
                        key={ver.version}
                        className="flex items-center justify-between rounded-xl border border-black/10 p-3.5 text-xs dark:border-white/10"
                      >
                        <div>
                          <p className="font-semibold text-zinc-900 dark:text-white">{ver.summary}</p>
                          <p className="text-zinc-500">
                            {new Date(ver.savedAt).toLocaleString()} · Template: {ver.snapshot.templateId}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            commitChange((prev) => ({
                              ...prev,
                              ...ver.snapshot,
                              profile: {
                                ...prev.profile,
                                ...ver.snapshot.profile,
                                profileImage: ver.snapshot.profile?.profileImage || prev.profile.profileImage,
                                coverImage: ver.snapshot.profile?.coverImage || prev.profile.coverImage,
                              },
                              business: {
                                ...prev.business,
                                ...ver.snapshot.business,
                                businessLogo: ver.snapshot.business?.businessLogo || prev.business.businessLogo,
                              },
                            }));
                            notify(`Loaded ${ver.summary} into editor (existing images kept). Click Save to apply.`, 'info');
                          }}
                          className="rounded-lg border border-black/15 px-3 py-1.5 font-semibold hover:border-[#4F46E5] dark:border-white/15"
                        >
                          Restore
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Live Preview Column */}
          <div className="xl:col-span-5">
            <div className="sticky top-20 rounded-2xl border border-black/10 bg-zinc-50 p-4 dark:border-white/10 dark:bg-[#101013]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  Live Card Preview
                </span>
                <div className="flex items-center gap-1 rounded-lg border border-black/10 bg-white p-0.5 dark:border-white/10 dark:bg-[#111524]">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('mobile')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      previewMode === 'mobile' ? 'bg-[#4F46E5] text-white' : 'text-zinc-500'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" /> Mobile
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('desktop')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      previewMode === 'desktop' ? 'bg-[#4F46E5] text-white' : 'text-zinc-500'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" /> Wide
                  </button>
                </div>
              </div>

              {/* QR Code, Share & NFC Setup tools live here in Card Studio (not inside the card) */}
              <div className="mb-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-black/10 bg-white px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap text-zinc-800 transition-colors hover:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524] dark:text-white"
                >
                  <QrCode className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8] shrink-0" />
                  <span>QR Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-black/10 bg-white px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap text-zinc-800 transition-colors hover:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524] dark:text-white"
                >
                  <Share2 className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8] shrink-0" />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNfcOpen(true)}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-black/10 bg-white px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap text-zinc-800 transition-colors hover:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524] dark:text-white"
                >
                  <Wifi className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8] shrink-0" />
                  <span>NFC Setup</span>
                </button>
              </div>

              <DigitalCardRenderer
                card={card}
                previewMode={previewMode}
                showControls
                isPreview={isNew || card.status !== 'published'}
                isStudioPreview
              />
            </div>
          </div>
        </div>

        <QRModal
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          slug={card.slug}
          title={card.business.businessName || card.title || 'Digital Card'}
        />
        <ShareModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          slug={card.slug}
          fullName={card.profile.fullName || card.title || 'Digital Card'}
          businessName={card.business.businessName || ''}
          onOpenQr={() => {
            setShareOpen(false);
            setQrOpen(true);
          }}
        />
        <NfcSetupModal
          open={nfcOpen}
          onClose={() => setNfcOpen(false)}
          slug={card.slug}
          title={card.business.businessName || card.title || 'Digital Card'}
        />
      </div>
    </PageTransition>
  );
}
