import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  Cloud,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  Images,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../../api/client';
import { useApp } from '../../contexts/AppContext';
import {
  isCloudSyncActive,
  saveCardLocalMirror,
  saveCardToCloud,
} from '../../services/firestoreSync';
import type { CardGalleryItem, CardServiceItem, DigitalCard } from '../../types';
import { PageTransition } from '../../components/animations/PageTransition';

const MAX_IMAGE_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB per photo
const MAX_GALLERY_ITEMS = 24;
const MAX_SERVICE_ITEMS = 30;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function isSupportedImageFile(file: File): boolean {
  const validMime = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type);
  const validExt = /\.(jpe?g|png|webp|avif)$/i.test(file.name);
  return validMime || validExt;
}

async function optimizeUploadedImage(
  file: File,
  maxWidth: number,
  quality = 0.82,
): Promise<string> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const MAX_TARGET_DATA_URL = 780_000;
  if (
    rawDataUrl.length <= MAX_TARGET_DATA_URL &&
    /^data:image\/(jpeg|jpg|png|webp|avif);base64,/i.test(rawDataUrl)
  ) {
    return rawDataUrl;
  }

  const isAlphaFormat = file.type === 'image/png' || file.type === 'image/webp';
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const widths = [maxWidth, Math.min(maxWidth, 1200), 900, 680, 520];
      const qualities = [quality, 0.74, 0.64, 0.54, 0.44];
      for (let i = 0; i < widths.length; i += 1) {
        const wLimit = widths[i];
        const scale = img.naturalWidth > wLimit ? wLimit / img.naturalWidth : 1;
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
}

function makeShortId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rand}`;
}

export function CardMediaServicesView({
  cards,
  onReload,
}: {
  cards: DigitalCard[];
  onReload: () => Promise<void>;
}) {
  const { user, notify } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedCardId = searchParams.get('cardId') || '';

  const [selectedCardId, setSelectedCardId] = useState<string>(() => {
    if (requestedCardId && cards.some((c) => c.id === requestedCardId)) return requestedCardId;
    return cards[0]?.id || '';
  });
  const [activeTab, setActiveTab] = useState<'photos' | 'services'>('photos');
  const [draftCard, setDraftCard] = useState<DigitalCard | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [draggingOver, setDraggingOver] = useState(false);
  const [pendingSwitchCardId, setPendingSwitchCardId] = useState<string | null>(null);

  // Add Service form state
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newTitleHi, setNewTitleHi] = useState('');
  const [newDescriptionHi, setNewDescriptionHi] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [showNewHindi, setShowNewHindi] = useState(false);
  const newServiceFileRef = useRef<HTMLInputElement>(null);

  // Keep selected card valid when cards load or ?cardId= changes
  useEffect(() => {
    if (cards.length === 0) {
      setSelectedCardId('');
      setDraftCard(null);
      return;
    }
    if (requestedCardId && cards.some((c) => c.id === requestedCardId)) {
      if (requestedCardId !== selectedCardId) {
        setSelectedCardId(requestedCardId);
      }
      return;
    }
    if (!selectedCardId || !cards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(cards[0].id);
    }
  }, [cards, requestedCardId, selectedCardId]);

  const sourceCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || null,
    [cards, selectedCardId],
  );

  // Load selected card snapshot into draft state when switching cards or after save reload
  useEffect(() => {
    if (!sourceCard) {
      setDraftCard(null);
      setDirty(false);
      return;
    }
    setDraftCard({
      ...sourceCard,
      profile: { ...sourceCard.profile },
      business: { ...sourceCard.business },
      services: Array.isArray(sourceCard.services)
        ? sourceCard.services.map((s) => ({ ...s }))
        : [],
      gallery: Array.isArray(sourceCard.gallery)
        ? sourceCard.gallery.map((g) => ({ ...g }))
        : [],
    });
    setDirty(false);
  }, [sourceCard]);

  const gallery = draftCard?.gallery || [];
  const services = draftCard?.services || [];

  const handleSelectCard = (cardId: string) => {
    if (cardId === selectedCardId) return;
    if (dirty) {
      setPendingSwitchCardId(cardId);
      return;
    }
    setPendingSwitchCardId(null);
    setSelectedCardId(cardId);
    setSearchParams({ cardId }, { replace: true });
  };

  const confirmSwitchCard = () => {
    if (!pendingSwitchCardId) return;
    const nextId = pendingSwitchCardId;
    setPendingSwitchCardId(null);
    setSelectedCardId(nextId);
    setSearchParams({ cardId: nextId }, { replace: true });
  };

  const handleBrandImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    field: 'profileImage' | 'coverImage' | 'businessLogo',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !draftCard) return;
    if (!isSupportedImageFile(file)) {
      notify('Only JPG, PNG, WEBP, or AVIF images are allowed.', 'error');
      return;
    }
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      notify('Image size must be under 25 MB.', 'error');
      return;
    }
    setUploading(true);
    try {
      const maxWidth = field === 'coverImage' ? 1600 : field === 'profileImage' ? 900 : 600;
      const dataUrl = await optimizeUploadedImage(file, maxWidth, field === 'coverImage' ? 0.84 : 0.82);
      setDraftCard((prev) => {
        if (!prev) return prev;
        return field === 'businessLogo'
          ? { ...prev, business: { ...prev.business, businessLogo: dataUrl } }
          : { ...prev, profile: { ...prev.profile, [field]: dataUrl } };
      });
      setDirty(true);
      notify('Brand image updated — click Save Changes to publish.', 'success');
    } catch {
      notify('Unable to process this image.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveBrandImage = (field: 'profileImage' | 'coverImage' | 'businessLogo') => {
    setDraftCard((prev) => {
      if (!prev) return prev;
      return field === 'businessLogo'
        ? { ...prev, business: { ...prev.business, businessLogo: '' } }
        : { ...prev, profile: { ...prev.profile, [field]: '' } };
    });
    setDirty(true);
  };

  const addGalleryFiles = async (fileList: FileList | File[]) => {
    if (!draftCard) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const remaining = MAX_GALLERY_ITEMS - (draftCard.gallery?.length || 0);
    if (remaining <= 0) {
      notify(`You can add up to ${MAX_GALLERY_ITEMS} business photos per card.`, 'error');
      return;
    }

    const toProcess = files.slice(0, remaining);
    setUploading(true);
    try {
      const added: CardGalleryItem[] = [];
      let skipped = 0;
      for (const file of toProcess) {
        if (!isSupportedImageFile(file) || file.size > MAX_IMAGE_UPLOAD_BYTES) {
          skipped += 1;
          continue;
        }
        const dataUrl = await optimizeUploadedImage(file, 1400, 0.82);
        added.push({
          id: makeShortId('img'),
          imageUrl: dataUrl,
          caption: '',
          visible: true,
          createdAt: new Date().toISOString(),
        });
      }
      if (added.length > 0) {
        setDraftCard((prev) =>
          prev ? { ...prev, gallery: [...(prev.gallery || []), ...added] } : prev,
        );
        setDirty(true);
        notify(
          `${added.length} ${added.length === 1 ? 'photo' : 'photos'} added — click Save Changes to publish.`,
          'success',
        );
      }
      if (skipped > 0) {
        notify(`${skipped} file(s) skipped (must be JPG/PNG/WEBP/AVIF under 25 MB).`, 'error');
      }
    } catch {
      notify('Unable to process selected photos.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleGalleryInput = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await addGalleryFiles(files);
    }
    e.target.value = '';
  };

  const handleGalleryDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDraggingOver(false);
    if (e.dataTransfer?.files?.length) {
      await addGalleryFiles(e.dataTransfer.files);
    }
  };

  const updateGalleryItem = (id: string, patch: Partial<CardGalleryItem>) => {
    setDraftCard((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        gallery: (prev.gallery || []).map((g) => (g.id === id ? { ...g, ...patch } : g)),
      };
    });
    setDirty(true);
  };

  const moveGalleryItem = (idx: number, dir: -1 | 1) => {
    setDraftCard((prev) => {
      if (!prev) return prev;
      const list = [...(prev.gallery || [])];
      const target = idx + dir;
      if (target < 0 || target >= list.length) return prev;
      [list[idx], list[target]] = [list[target], list[idx]];
      return { ...prev, gallery: list };
    });
    setDirty(true);
  };

  const removeGalleryItem = (id: string) => {
    setDraftCard((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        gallery: (prev.gallery || []).filter((g) => g.id !== id),
      };
    });
    setDirty(true);
  };

  const handleNewServicePhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isSupportedImageFile(file) || file.size > MAX_IMAGE_UPLOAD_BYTES) {
      notify('Service photo must be JPG, PNG, WEBP, or AVIF under 25 MB.', 'error');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await optimizeUploadedImage(file, 900, 0.82);
      setNewImageUrl(dataUrl);
    } catch {
      notify('Unable to process service photo.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleAddService = () => {
    if (!draftCard) return;
    const title = newTitle.trim();
    if (!title) {
      notify('Please enter a service name first.', 'error');
      return;
    }
    if ((draftCard.services?.length || 0) >= MAX_SERVICE_ITEMS) {
      notify(`You can add up to ${MAX_SERVICE_ITEMS} services per card.`, 'error');
      return;
    }
    const item: CardServiceItem = {
      id: makeShortId('svc'),
      title,
      ...(newTitleHi.trim() ? { titleHi: newTitleHi.trim() } : {}),
      description: newDescription.trim(),
      ...(newDescriptionHi.trim() ? { descriptionHi: newDescriptionHi.trim() } : {}),
      ...(newPrice.trim() ? { price: newPrice.trim() } : {}),
      ...(newCategory.trim() ? { category: newCategory.trim() } : {}),
      ...(newImageUrl ? { imageUrl: newImageUrl } : {}),
      visible: true,
    };
    setDraftCard((prev) =>
      prev ? { ...prev, services: [...(prev.services || []), item] } : prev,
    );
    setNewTitle('');
    setNewCategory('');
    setNewPrice('');
    setNewDescription('');
    setNewTitleHi('');
    setNewDescriptionHi('');
    setNewImageUrl('');
    setShowNewHindi(false);
    setDirty(true);
    notify('Service added — click Save Changes to publish.', 'success');
  };

  const updateServiceItem = (id: string, patch: Partial<CardServiceItem>) => {
    setDraftCard((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        services: (prev.services || []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
      };
    });
    setDirty(true);
  };

  const handleServiceItemPhoto = async (e: ChangeEvent<HTMLInputElement>, serviceId: string) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isSupportedImageFile(file) || file.size > MAX_IMAGE_UPLOAD_BYTES) {
      notify('Service photo must be JPG, PNG, WEBP, or AVIF under 25 MB.', 'error');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await optimizeUploadedImage(file, 900, 0.82);
      updateServiceItem(serviceId, { imageUrl: dataUrl });
    } catch {
      notify('Unable to process service photo.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const moveServiceItem = (idx: number, dir: -1 | 1) => {
    setDraftCard((prev) => {
      if (!prev) return prev;
      const list = [...(prev.services || [])];
      const target = idx + dir;
      if (target < 0 || target >= list.length) return prev;
      [list[idx], list[target]] = [list[target], list[idx]];
      return { ...prev, services: list };
    });
    setDirty(true);
  };

  const removeServiceItem = (id: string) => {
    setDraftCard((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        services: (prev.services || []).filter((s) => s.id !== id),
      };
    });
    setDirty(true);
  };

  const handleSave = async () => {
    if (!draftCard || saving) return;
    setSaving(true);
    try {
      const payload = {
        profile: draftCard.profile,
        business: draftCard.business,
        services: draftCard.services || [],
        gallery: draftCard.gallery || [],
        version: draftCard.version,
      };

      let savedCard: DigitalCard;
      try {
        const res = await api.updateCard(draftCard.id, payload);
        savedCard = res.card;
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 409) {
          const latestList = await api.getMyCards();
          const latestCard = latestList.cards.find((c) => c.id === draftCard.id);
          if (!latestCard) throw err;
          const retry = await api.updateCard(draftCard.id, {
            ...payload,
            version: latestCard.version,
          });
          savedCard = retry.card;
        } else {
          throw err;
        }
      }

      saveCardLocalMirror(savedCard, user?.email);

      let cloudStatus: 'synced' | 'partial' | 'no_cloud_auth' | 'failed' = 'no_cloud_auth';
      if (isCloudSyncActive()) {
        try {
          cloudStatus = await saveCardToCloud(savedCard);
        } catch {
          cloudStatus = 'failed';
        }
      }

      setDraftCard(savedCard);
      setDirty(false);
      await onReload();

      if (cloudStatus === 'synced') {
        notify('Photos & services saved live and backed up to cloud!', 'success');
      } else if (cloudStatus === 'partial') {
        notify('Saved live! Some photos are retrying cloud backup automatically.', 'info');
      } else if (cloudStatus === 'failed') {
        notify('Saved on server; cloud backup will retry next time you open your dashboard.', 'info');
      } else {
        notify('Photos & services saved to your card!', 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save changes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (cards.length === 0) {
    return (
      <PageTransition>
        <div className="rounded-2xl border border-dashed border-black/15 bg-white p-10 text-center dark:border-white/15 dark:bg-[#111524]">
          <Images className="mx-auto h-9 w-9 text-[#4F46E5] dark:text-[#818CF8]" />
          <h1 className="mt-4 text-xl font-bold text-zinc-900 dark:text-white">
            Photos &amp; Services
          </h1>
          <p className="mt-2 max-w-md mx-auto text-sm text-zinc-500">
            Create your first digital business card to upload business photos, logos, and showcase the services you offer.
          </p>
          <Link
            to="/dashboard/cards/new"
            className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-2 text-xs font-semibold text-white hover:bg-[#4338CA]"
          >
            <Plus className="h-4 w-4" /> Create First Card
          </Link>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="space-y-6">
        {/* Header & Save Bar */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">
              Photos &amp; Services
            </h1>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
              <Cloud className={`h-3.5 w-3.5 ${isCloudSyncActive() ? 'text-emerald-500' : 'text-amber-500'}`} />
              <span>
                Upload business photos (up to 25 MB each) and list your services so visitors see them right on your live card.
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {draftCard && (
              <>
                <Link
                  to={`/dashboard/cards/${draftCard.id}/edit`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524] dark:text-zinc-200"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Full Studio</span>
                </Link>
                {draftCard.status === 'published' && (
                  <Link
                    to={`/card/${draftCard.slug}`}
                    target="_blank"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524] dark:text-zinc-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                    <span>View Live</span>
                  </Link>
                )}
              </>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || uploading || !draftCard || !dirty}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:bg-[#4338CA] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : dirty ? 'Save Changes' : 'All Saved'}</span>
            </button>
          </div>
        </div>

        {/* Card Selector */}
        <div className="rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-[#111524]">
          <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            Select Card to Manage
          </p>
          <div className="flex flex-wrap gap-2">
            {cards.map((c) => {
              const selected = c.id === selectedCardId;
              const photoCount = (c.gallery || []).length;
              const serviceCount = (c.services || []).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCard(c.id)}
                  className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    selected
                      ? 'border-[#4F46E5] bg-[#4F46E5]/10 text-zinc-900 dark:text-white'
                      : 'border-black/10 bg-zinc-50 text-zinc-700 hover:border-black/25 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/25'
                  }`}
                >
                  {c.profile.profileImage ? (
                    <img
                      src={c.profile.profileImage}
                      alt={c.title}
                      className="h-9 w-9 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#4F46E5]/15 text-xs font-bold text-[#4F46E5] dark:text-[#818CF8]">
                      {(c.title || 'NX').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{c.title}</p>
                    <p className="font-mono-data text-[10px] text-zinc-500">
                      {photoCount} {photoCount === 1 ? 'photo' : 'photos'} · {serviceCount}{' '}
                      {serviceCount === 1 ? 'service' : 'services'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          {pendingSwitchCardId && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs">
              <span className="font-medium text-amber-700 dark:text-amber-300">
                You have unsaved changes. Switch cards and discard them?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingSwitchCardId(null)}
                  className="rounded-lg border border-black/15 px-2.5 py-1 font-medium text-zinc-700 dark:border-white/15 dark:text-zinc-200"
                >
                  Stay Here
                </button>
                <button
                  type="button"
                  onClick={confirmSwitchCard}
                  className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                >
                  Discard &amp; Switch
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-2 border-b border-black/10 dark:border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('photos')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
              activeTab === 'photos'
                ? 'border-[#4F46E5] text-[#4F46E5] dark:text-[#818CF8]'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <Images className="h-4 w-4" />
            <span>Business Photos</span>
            <span className="font-mono-data rounded-md bg-black/5 px-1.5 py-0.5 text-[11px] dark:bg-white/10">
              {gallery.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('services')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
              activeTab === 'services'
                ? 'border-[#4F46E5] text-[#4F46E5] dark:text-[#818CF8]'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <Briefcase className="h-4 w-4" />
            <span>Business Services</span>
            <span className="font-mono-data rounded-md bg-black/5 px-1.5 py-0.5 text-[11px] dark:bg-white/10">
              {services.length}
            </span>
          </button>
        </div>

        {draftCard && activeTab === 'photos' && (
          <div className="space-y-6">
            {/* Brand Images Strip */}
            <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Brand Identity Photos</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Quickly update your profile photo, cover banner, or business logo.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[
                  {
                    field: 'profileImage' as const,
                    label: 'Profile Photo',
                    value: draftCard.profile.profileImage,
                    aspect: 'aspect-square max-w-[110px]',
                  },
                  {
                    field: 'coverImage' as const,
                    label: 'Cover Banner',
                    value: draftCard.profile.coverImage,
                    aspect: 'aspect-[16/9] w-full',
                  },
                  {
                    field: 'businessLogo' as const,
                    label: 'Business Logo',
                    value: draftCard.business.businessLogo,
                    aspect: 'aspect-square max-w-[110px]',
                  },
                ].map((slot) => (
                  <div
                    key={slot.field}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-black/10 bg-zinc-50 p-3.5 dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <div>
                      <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        {slot.label}
                      </p>
                      <div className={`mt-2 overflow-hidden rounded-lg border border-black/10 bg-zinc-200/60 dark:border-white/10 dark:bg-black/40 ${slot.aspect}`}>
                        {slot.value ? (
                          <img
                            src={slot.value}
                            alt={slot.label}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full min-h-[72px] w-full items-center justify-center text-[11px] text-zinc-500">
                            Not set
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-black/15 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 hover:border-[#4F46E5] dark:border-white/15 dark:bg-[#111524] dark:text-zinc-200">
                        <Upload className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                        <span>{slot.value ? 'Replace' : 'Upload'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          onChange={(e) => handleBrandImageUpload(e, slot.field)}
                          className="hidden"
                        />
                      </label>
                      {slot.value && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBrandImage(slot.field)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                          aria-label={`Remove ${slot.label}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Business Gallery Uploader */}
            <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                    Business Photo Gallery
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Add office, storefront, product, team, or work-sample photos ({gallery.length}/{MAX_GALLERY_ITEMS}).
                  </p>
                </div>
                <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#4F46E5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4338CA]">
                  <ImagePlus className="h-4 w-4" />
                  <span>{uploading ? 'Processing...' : 'Add Photos'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    onChange={handleGalleryInput}
                    disabled={uploading || gallery.length >= MAX_GALLERY_ITEMS}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingOver(true);
                }}
                onDragLeave={() => setDraggingOver(false)}
                onDrop={handleGalleryDrop}
                className={`mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                  draggingOver
                    ? 'border-[#4F46E5] bg-[#4F46E5]/5'
                    : 'border-black/15 bg-zinc-50/70 dark:border-white/15 dark:bg-white/[0.02]'
                }`}
              >
                <Upload className="h-6 w-6 text-[#4F46E5] dark:text-[#818CF8]" />
                <p className="mt-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Drag &amp; drop multiple business photos here
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  JPG, PNG, WEBP, or AVIF · Up to 25 MB each · Auto-optimized for fast loading
                </p>
              </div>

              {/* Gallery Items Grid */}
              {gallery.length > 0 && (
                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {gallery.map((item, idx) => (
                    <div
                      key={item.id}
                      className={`overflow-hidden rounded-xl border bg-zinc-50 transition-opacity dark:bg-white/[0.03] ${
                        item.visible
                          ? 'border-black/10 dark:border-white/10'
                          : 'border-dashed border-zinc-400/50 opacity-70'
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-900">
                        <img
                          src={item.imageUrl}
                          alt={item.caption || `Business photo ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        {!item.visible && (
                          <span className="absolute left-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                            Hidden
                          </span>
                        )}
                      </div>
                      <div className="space-y-2.5 p-3">
                        <input
                          type="text"
                          value={item.caption || ''}
                          onChange={(e) => updateGalleryItem(item.id, { caption: e.target.value })}
                          placeholder="Add photo caption (optional)..."
                          maxLength={160}
                          className="h-9 w-full rounded-lg border border-black/15 bg-white px-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#111114]"
                        />
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveGalleryItem(idx, -1)}
                              disabled={idx === 0}
                              aria-label="Move photo up"
                              className="rounded-lg border border-black/10 p-1.5 text-zinc-600 hover:border-[#4F46E5] disabled:opacity-35 dark:border-white/10 dark:text-zinc-300"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveGalleryItem(idx, 1)}
                              disabled={idx === gallery.length - 1}
                              aria-label="Move photo down"
                              className="rounded-lg border border-black/10 p-1.5 text-zinc-600 hover:border-[#4F46E5] disabled:opacity-35 dark:border-white/10 dark:text-zinc-300"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateGalleryItem(item.id, { visible: !item.visible })}
                              className="inline-flex items-center gap-1 rounded-lg border border-black/10 px-2 py-1.5 text-[11px] font-medium text-zinc-600 hover:border-[#4F46E5] dark:border-white/10 dark:text-zinc-300"
                            >
                              {item.visible ? (
                                <>
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>Shown</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="h-3.5 w-3.5" />
                                  <span>Hidden</span>
                                </>
                              )}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeGalleryItem(item.id)}
                            aria-label="Delete photo"
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {draftCard && activeTab === 'services' && (
          <div className="space-y-6">
            {/* Add Service Form */}
            <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">
                Add a Business Service
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                List what you offer with optional pricing, category, photo, and Hindi translation.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Service name (e.g. Website Design) *"
                  maxLength={120}
                  className="h-10 rounded-xl border border-black/15 bg-zinc-50 px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
                />
                <input
                  type="text"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  placeholder="Price (e.g. ₹4,999 or Custom)"
                  maxLength={60}
                  className="h-10 rounded-xl border border-black/15 bg-zinc-50 px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
                />
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="Category tag (optional)"
                  maxLength={60}
                  className="h-10 rounded-xl border border-black/15 bg-zinc-50 px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
                />
              </div>

              <textarea
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Short description of this service..."
                className="mt-3 w-full rounded-xl border border-black/15 bg-zinc-50 p-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
              />

              {showNewHindi && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={newTitleHi}
                    onChange={(e) => setNewTitleHi(e.target.value)}
                    placeholder="Service name in Hindi (optional)"
                    maxLength={120}
                    className="h-10 rounded-xl border border-black/15 bg-zinc-50 px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
                  />
                  <input
                    type="text"
                    value={newDescriptionHi}
                    onChange={(e) => setNewDescriptionHi(e.target.value)}
                    placeholder="Description in Hindi (optional)"
                    maxLength={500}
                    className="h-10 rounded-xl border border-black/15 bg-zinc-50 px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
                  />
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => newServiceFileRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-black/15 px-3 text-xs font-medium text-zinc-700 hover:border-[#4F46E5] dark:border-white/15 dark:text-zinc-200"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-[#4F46E5] dark:text-[#818CF8]" />
                    <span>{newImageUrl ? 'Change Photo' : 'Add Service Photo'}</span>
                  </button>
                  <input
                    ref={newServiceFileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    onChange={handleNewServicePhoto}
                    className="hidden"
                  />
                  {newImageUrl && (
                    <div className="flex items-center gap-1.5">
                      <img
                        src={newImageUrl}
                        alt="New service preview"
                        className="h-9 w-9 rounded-lg border border-black/10 object-cover dark:border-white/10"
                      />
                      <button
                        type="button"
                        onClick={() => setNewImageUrl('')}
                        className="text-[11px] text-red-500 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowNewHindi((v) => !v)}
                    className="rounded-lg border border-black/10 px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 hover:text-[#4F46E5] dark:hover:text-[#818CF8] dark:border-white/10"
                  >
                    {showNewHindi ? 'Hide Hindi fields' : '+ Hindi text'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAddService}
                  disabled={!newTitle.trim() || uploading}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Service</span>
                </button>
              </div>
            </div>

            {/* Existing Services List */}
            <div className="space-y-3">
              {services.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-black/15 bg-white p-8 text-center dark:border-white/15 dark:bg-[#111524]">
                  <Briefcase className="mx-auto h-7 w-7 text-zinc-400" />
                  <p className="mt-2 text-sm font-semibold text-zinc-900 dark:text-white">
                    No services added yet
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Add your products or services above so customers can browse them and enquire directly on WhatsApp.
                  </p>
                </div>
              ) : (
                services.map((svc, idx) => (
                  <div
                    key={svc.id}
                    className={`rounded-2xl border bg-white p-4 dark:bg-[#111524] ${
                      svc.visible
                        ? 'border-black/10 dark:border-white/10'
                        : 'border-dashed border-zinc-400/50 opacity-70'
                    }`}
                  >
                    <div className="flex flex-col gap-4 sm:flex-row">
                      {/* Optional Thumbnail */}
                      <div className="shrink-0">
                        <div className="h-20 w-20 overflow-hidden rounded-xl border border-black/10 bg-zinc-100 dark:border-white/10 dark:bg-black/40">
                          {svc.imageUrl ? (
                            <img
                              src={svc.imageUrl}
                              alt={svc.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-zinc-400">
                              <Briefcase className="h-6 w-6" />
                            </div>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <label className="cursor-pointer text-[11px] font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline">
                            {svc.imageUrl ? 'Replace' : 'Photo'}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/avif"
                              onChange={(e) => handleServiceItemPhoto(e, svc.id)}
                              className="hidden"
                            />
                          </label>
                          {svc.imageUrl && (
                            <button
                              type="button"
                              onClick={() => updateServiceItem(svc.id, { imageUrl: undefined })}
                              className="text-[11px] text-zinc-400 hover:text-red-500"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Editable Fields */}
                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <input
                            type="text"
                            value={svc.title}
                            onChange={(e) => updateServiceItem(svc.id, { title: e.target.value })}
                            placeholder="Service name"
                            maxLength={120}
                            className="h-9 rounded-lg border border-black/15 bg-zinc-50 px-2.5 text-xs font-semibold outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
                          />
                          <input
                            type="text"
                            value={svc.price || ''}
                            onChange={(e) => updateServiceItem(svc.id, { price: e.target.value })}
                            placeholder="Price (optional)"
                            maxLength={60}
                            className="h-9 rounded-lg border border-black/15 bg-zinc-50 px-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
                          />
                          <input
                            type="text"
                            value={svc.category || ''}
                            onChange={(e) => updateServiceItem(svc.id, { category: e.target.value })}
                            placeholder="Category (optional)"
                            maxLength={60}
                            className="h-9 rounded-lg border border-black/15 bg-zinc-50 px-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
                          />
                        </div>
                        <textarea
                          value={svc.description}
                          onChange={(e) =>
                            updateServiceItem(svc.id, { description: e.target.value })
                          }
                          rows={2}
                          maxLength={500}
                          placeholder="Short description..."
                          className="w-full rounded-lg border border-black/15 bg-zinc-50 p-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-black/30"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => moveServiceItem(idx, -1)}
                              disabled={idx === 0}
                              aria-label="Move service up"
                              className="rounded-lg border border-black/10 p-1.5 text-zinc-600 hover:border-[#4F46E5] disabled:opacity-35 dark:border-white/10 dark:text-zinc-300"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveServiceItem(idx, 1)}
                              disabled={idx === services.length - 1}
                              aria-label="Move service down"
                              className="rounded-lg border border-black/10 p-1.5 text-zinc-600 hover:border-[#4F46E5] disabled:opacity-35 dark:border-white/10 dark:text-zinc-300"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateServiceItem(svc.id, { visible: !svc.visible })}
                              className="inline-flex items-center gap-1 rounded-lg border border-black/10 px-2.5 py-1.5 text-[11px] font-medium text-zinc-600 hover:border-[#4F46E5] dark:border-white/10 dark:text-zinc-300"
                            >
                              {svc.visible ? (
                                <>
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>Visible on card</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="h-3.5 w-3.5" />
                                  <span>Hidden</span>
                                </>
                              )}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeServiceItem(svc.id)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
