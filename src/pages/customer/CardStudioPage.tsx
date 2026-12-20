import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  GripVertical,
  History,
  Image as ImageIcon,
  Monitor,
  Plus,
  QrCode,
  Redo2,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  isCloudSyncActive,
  loadMyCardsFromCloud,
  saveCardToCloud,
} from '../../services/firestoreSync';
import { useApp } from '../../contexts/AppContext';
import { CARD_TEMPLATES } from '../../constants/plans';
import type {
  CardSection,
  DigitalCard,
  IndustryCategory,
  SocialLink,
  SocialPlatform,
  TemplateId,
} from '../../types';
import {
  computeCardQualityScore,
  normalizeSlug,
  sanitizeCardImportJson,
  validateSafeUrl,
} from '../../utils/cardLogic';
import { DigitalCardRenderer } from '../../components/cards/DigitalCardRenderer';
import { QRModal } from '../../components/cards/QRModal';
import { NfcSetupModal } from '../../components/cards/NfcSetupModal';
import { PageTransition } from '../../components/animations/PageTransition';

function createEmptyCard(ownerName: string, ownerEmail: string, ownerPhone: string, businessName: string): DigitalCard {
  const now = new Date().toISOString();
  const baseSlug = normalizeSlug(businessName || ownerName || `card-${Date.now().toString().slice(-4)}`) || `card-${Date.now().toString().slice(-4)}`;
  return {
    id: 'new',
    ownerId: '',
    slug: `${baseSlug}-${Math.random().toString(36).slice(2, 5)}`,
    title: `${businessName || ownerName || 'My'} Connect Card`,
    status: 'draft',
    isPublic: false,
    templateId: 'orange-tech',
    language: 'bilingual',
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
      accentColor: '#FF4D00',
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
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { user, notify } = useApp();

  const [card, setCard] = useState<DigitalCard>(() =>
    createEmptyCard(user?.fullName || '', user?.email || '', user?.phone || '', user?.businessName || ''),
  );
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [activeTab, setActiveTab] = useState<'identity' | 'contact' | 'sections' | 'design' | 'versions'>('identity');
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
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const draftStorageKey = `nx_studio_draft_${user?.id || 'anon'}_${isNew ? 'new' : id}`;

  // Load existing card, apply ?template= query param, or restore local draft
  useEffect(() => {
    if (isNew) {
      const requestedTemplate = templateParam
        ? CARD_TEMPLATES.find((t) => t.id === templateParam)
        : undefined;

      if (requestedTemplate) {
        const fresh = createEmptyCard(
          user?.fullName || '',
          user?.email || '',
          user?.phone || '',
          user?.businessName || '',
        );
        setCard({
          ...fresh,
          templateId: requestedTemplate.id,
          theme: {
            ...fresh.theme,
            backgroundColor: requestedTemplate.defaults.backgroundColor,
            surfaceColor: requestedTemplate.defaults.surfaceColor,
            textColor: requestedTemplate.defaults.textColor,
            accentColor: requestedTemplate.defaults.accentColor,
          },
        });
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
  }, [id, isNew, templateParam, draftStorageKey, navigate, notify, user?.fullName, user?.email, user?.phone, user?.businessName]);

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
    const clean = normalizeSlug(card.slug);
    if (clean.length < 3) {
      setSlugStatus({ checking: false, available: false, reason: 'Minimum 3 characters required.' });
      return;
    }
    let active = true;
    setSlugStatus((prev) => ({ ...prev, checking: true }));
    const timer = window.setTimeout(() => {
      api
        .checkSlug(clean, isNew ? undefined : card.id)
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
  }, [card.slug, card.id, isNew]);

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
    // Keep already-compact files untouched
    if (file.size <= 450 * 1024) return rawDataUrl;

    const maxWidth = field === 'coverImage' ? 1600 : field === 'profileImage' ? 900 : 600;
    const isAlphaFormat = file.type === 'image/png' || file.type === 'image/webp';

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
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
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outputMime = isAlphaFormat ? 'image/webp' : 'image/jpeg';
        const optimized = canvas.toDataURL(outputMime, field === 'coverImage' ? 0.84 : 0.82);
        resolve(optimized && optimized.length < rawDataUrl.length ? optimized : rawDataUrl);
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
      normalizeSlug(card.business.businessName || card.profile.fullName || 'my-card') || 'my-card';
    const next = `${base.slice(0, 36)}-${Math.random().toString(36).slice(2, 6)}`;
    commitChange((p) => ({ ...p, slug: next }));
    setPublishError('');
  };

  const handleSave = async (publishNow?: boolean) => {
    setPublishError('');
    const cleanSlug = normalizeSlug(card.slug);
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
        let cloudFailed = false;
        if (isCloudSyncActive()) {
          await saveCardToCloud(res.card).catch((cloudErr) => {
            cloudFailed = true;
            console.warn('Cloud card backup failed:', cloudErr);
          });
        }
        localStorage.removeItem(draftStorageKey);
        setCard(res.card);
        notify(
          cloudFailed
            ? 'Card created on server. Cloud backup will retry on next open.'
            : nextStatus === 'published'
              ? 'Card created, published live & backed up to cloud!'
              : 'Draft card created & backed up to cloud!',
          cloudFailed ? 'info' : 'success',
        );
        navigate(`/dashboard/cards/${res.card.id}/edit`, { replace: true });
      } else {
        const res = await api.updateCard(card.id, payload);
        let cloudFailed = false;
        if (isCloudSyncActive()) {
          await saveCardToCloud(res.card).catch((cloudErr) => {
            cloudFailed = true;
            console.warn('Cloud card backup failed:', cloudErr);
          });
        }
        setCard(res.card);
        localStorage.removeItem(draftStorageKey);
        notify(
          cloudFailed
            ? 'Card updated on server. Cloud backup will retry on next open.'
            : nextStatus === 'published'
              ? 'Card saved, published live & backed up to cloud!'
              : 'Changes saved & backed up to cloud!',
          cloudFailed ? 'info' : 'success',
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
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#FF4D00] border-t-transparent" />
      </div>
    );
  }

  return (
    <PageTransition>
      <div className="space-y-6">
        {/* Studio Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#151518]">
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
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#FF4D00] px-4 text-xs font-semibold text-white hover:bg-[#E04400] disabled:opacity-60"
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
            <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#151518]">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-white">
                  <Sparkles className="h-4 w-4 text-[#FF4D00]" />
                  Card Readiness Score
                </span>
                <span className="font-mono-data font-bold tabular-nums text-[#FF4D00]">
                  {quality.score}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                <div
                  className="h-full bg-[#FF4D00] transition-all duration-300"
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

            {/* Section Tabs */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-black/10 bg-white p-1.5 dark:border-white/10 dark:bg-[#151518]">
              {(
                [
                  { id: 'identity', label: 'Identity & Slug' },
                  { id: 'contact', label: 'Contact & Social' },
                  { id: 'sections', label: 'Sections & Order' },
                  { id: 'design', label: '15 Templates & Theme' },
                  { id: 'versions', label: `Versions (${card.versions.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    activeTab === tab.id
                      ? 'bg-[#FF4D00] text-white'
                      : 'text-zinc-600 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/5'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Panels */}
            <div className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#151518]">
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                          className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-[#FF4D00] hover:underline"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 font-mono-data text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                            ? `Available: /card/${normalizeSlug(card.slug)}`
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#0C0C0D]"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#0C0C0D]"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
                      />
                    </div>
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                            className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                            className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                      className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                      className="mt-1.5 w-full rounded-xl border border-black/15 bg-transparent p-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                        className="mt-1.5 w-full rounded-xl border border-black/15 bg-transparent p-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
                      />
                    </div>
                  )}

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
                          <label className="flex flex-1 cursor-pointer items-center gap-2 text-xs font-medium hover:text-[#FF4D00]">
                            {item.current ? (
                              <img
                                src={item.current}
                                alt={item.label}
                                className="h-6 w-6 rounded object-cover"
                              />
                            ) : (
                              <ImageIcon className="h-4 w-4 text-[#FF4D00]" />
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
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
                          className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-transparent px-3 text-sm outline-none focus:border-[#FF4D00] dark:border-white/15"
                        />
                      </div>
                    )}
                  </div>

                  {/* Social Links Builder */}
                  <div className="border-t border-black/10 pt-4 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        Social Links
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
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FF4D00]/10 px-2.5 py-1.5 text-xs font-semibold text-[#FF4D00]"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Link
                      </button>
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
                              className="h-9 rounded-lg border border-black/15 bg-white px-2 text-xs sm:col-span-3 dark:border-white/15 dark:bg-[#0C0C0D]"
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
                      className="inline-flex items-center gap-1 rounded-lg bg-[#FF4D00] px-3 py-1.5 text-xs font-semibold text-white"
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
                        className="w-full rounded-lg border border-black/15 bg-transparent p-2.5 text-xs outline-none focus:border-[#FF4D00] dark:border-white/15"
                      />
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'design' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                      Choose from 15 Interactive Card Templates
                    </h2>
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {CARD_TEMPLATES.map((tpl) => {
                        const selected = card.templateId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => handleApplyTemplate(tpl.id)}
                            className={`rounded-xl border p-3 text-left transition-all ${
                              selected
                                ? 'border-[#FF4D00] bg-[#FF4D00]/10'
                                : 'border-black/10 hover:border-black/25 dark:border-white/10 dark:hover:border-white/25'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-zinc-900 dark:text-white">
                                {tpl.name}
                              </span>
                              <span
                                className="h-3.5 w-3.5 rounded-full border border-white/30"
                                style={{ backgroundColor: tpl.defaults.accentColor }}
                              />
                            </div>
                            <p className="mt-1 text-[11px] capitalize text-zinc-500">
                              {tpl.layoutMode} layout
                            </p>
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#0C0C0D]"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#0C0C0D]"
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
                        className="mt-1.5 h-10 w-full rounded-xl border border-black/15 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#0C0C0D]"
                      >
                        <option value="compact">Compact</option>
                        <option value="standard">Standard</option>
                        <option value="editorial">Editorial Large</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'versions' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-zinc-500">
                    <History className="h-4 w-4 text-[#FF4D00]" />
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
                            }));
                            notify(`Loaded ${ver.summary} into editor. Click Save to apply.`, 'info');
                          }}
                          className="rounded-lg border border-black/15 px-3 py-1.5 font-semibold hover:border-[#FF4D00] dark:border-white/15"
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
                <div className="flex items-center gap-1 rounded-lg border border-black/10 bg-white p-0.5 dark:border-white/10 dark:bg-[#151518]">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('mobile')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      previewMode === 'mobile' ? 'bg-[#FF4D00] text-white' : 'text-zinc-500'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" /> Mobile
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('desktop')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      previewMode === 'desktop' ? 'bg-[#FF4D00] text-white' : 'text-zinc-500'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" /> Wide
                  </button>
                </div>
              </div>

              {/* QR Code & NFC Setup tools live here in Card Studio (not inside the card) */}
              <div className="mb-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-[#FF4D00] dark:border-white/15 dark:bg-[#151518] dark:text-white"
                >
                  <QrCode className="h-4 w-4 text-[#FF4D00]" />
                  <span>QR Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNfcOpen(true)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-[#FF4D00] dark:border-white/15 dark:bg-[#151518] dark:text-white"
                >
                  <Wifi className="h-4 w-4 text-[#FF4D00]" />
                  <span>NFC Setup</span>
                </button>
              </div>

              <DigitalCardRenderer
                card={card}
                previewMode={previewMode}
                showControls
                isPreview={isNew || card.status !== 'published'}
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
