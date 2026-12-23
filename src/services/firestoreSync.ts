import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { api } from '../api/client';
import type {
  BillingCycle,
  CardMessage,
  DigitalCard,
  OrderRecord,
  PlanId,
  SupportTicket,
  UpgradeRequest,
  UserAccount,
} from '../types';
import { projectPersonalInfoForPublic } from '../utils/personalCardLogic';
import {
  cardHasMissingAssetsInCloud,
  hasUsableImageUrl,
  mergeCardSafely,
  normalizeImageDataUrlPrefix,
} from '../utils/cardMergeLogic';

export interface SubscriptionGrant {
  id: string;
  customerEmail: string;
  planId: PlanId;
  billingCycle: BillingCycle;
  status: 'active' | 'expired' | 'cancelled';
  paymentMethod: 'whatsapp' | 'manual_upi';
  paymentRef?: string;
  amountInr?: number;
  startedAt: string;
  expiresAt: string;
  activatedBy?: string;
  updatedAt: string;
}

const LOCAL_MIRROR_PREFIX = 'nx_cards_mirror_';
const MAX_LOCAL_MIRROR_DATA_URL = 650_000;

function mirrorKeyForEmail(email?: string): string {
  const clean = (email || 'anon').trim().toLowerCase();
  return `${LOCAL_MIRROR_PREFIX}${clean}`;
}

function stripHeavyMediaForMirror(card: DigitalCard): DigitalCard {
  const next: DigitalCard = {
    ...card,
    profile: { ...card.profile },
    business: { ...card.business },
  };
  if (next.profile.profileImage && next.profile.profileImage.length > MAX_LOCAL_MIRROR_DATA_URL) {
    delete next.profile.profileImage;
  }
  if (next.profile.coverImage && next.profile.coverImage.length > MAX_LOCAL_MIRROR_DATA_URL) {
    delete next.profile.coverImage;
  }
  if (next.business.businessLogo && next.business.businessLogo.length > MAX_LOCAL_MIRROR_DATA_URL) {
    delete next.business.businessLogo;
  }
  if (Array.isArray(next.services)) {
    next.services = next.services.map((svc) =>
      svc.imageUrl && svc.imageUrl.length > MAX_LOCAL_MIRROR_DATA_URL
        ? { ...svc, imageUrl: undefined }
        : svc,
    );
  }
  if (Array.isArray(next.gallery)) {
    next.gallery = next.gallery.filter(
      (item) => !item.imageUrl || item.imageUrl.length <= MAX_LOCAL_MIRROR_DATA_URL,
    );
  }
  return next;
}

export function loadCardsLocalMirror(email?: string): DigitalCard[] {
  if (typeof localStorage === 'undefined' || !email) return [];
  try {
    const raw = localStorage.getItem(mirrorKeyForEmail(email));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DigitalCard[]) : [];
  } catch {
    return [];
  }
}

export function saveCardLocalMirror(card: DigitalCard, email?: string): void {
  if (typeof localStorage === 'undefined') return;
  const effectiveEmail = email || card.ownerEmail || auth.currentUser?.email || '';
  if (!effectiveEmail) return;
  const key = mirrorKeyForEmail(effectiveEmail);
  const existing = loadCardsLocalMirror(effectiveEmail).filter((c) => c.id !== card.id);
  const updated = [card, ...existing].slice(0, 30);
  try {
    localStorage.setItem(key, JSON.stringify(updated));
  } catch {
    try {
      const compact = updated.map((c) => stripHeavyMediaForMirror(c));
      localStorage.setItem(key, JSON.stringify(compact));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
}

export function removeCardLocalMirror(cardId: string, email?: string): void {
  if (typeof localStorage === 'undefined' || !email) return;
  try {
    const key = mirrorKeyForEmail(email);
    const filtered = loadCardsLocalMirror(email).filter((c) => c.id !== cardId);
    localStorage.setItem(key, JSON.stringify(filtered));
  } catch {
    // Ignore storage errors
  }
}

const MAX_CLOUD_ASSET_DATA_URL_LENGTH = 840_000; // safely below 920k rule & 1MB doc limit
const VALID_ASSET_SLOTS = ['profile', 'cover', 'logo'] as const;
type AssetSlot = (typeof VALID_ASSET_SLOTS)[number];

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function isVerifiedFirebaseUser(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified && auth.currentUser.email);
}

function sanitizeCardId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `card_${Date.now()}`;
}

function sanitizeAssetItemId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return cleaned || `item_${Date.now().toString(36)}`;
}

function sanitizeSlug(rawSlug: string): string {
  const cleaned = rawSlug
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return cleaned.length >= 3 ? cleaned : `card-${Date.now().toString(36)}`;
}

const STRICT_CLOUD_MIME_RE = /^data:image\/(jpeg|jpg|png|webp|avif);base64,/;

async function shrinkDataUrlForCloud(dataUrl: string, maxLength = MAX_CLOUD_ASSET_DATA_URL_LENGTH): Promise<string> {
  const normalized = normalizeImageDataUrlPrefix(dataUrl);
  if (!normalized.startsWith('data:image/')) return normalized;
  if (normalized.length <= maxLength && STRICT_CLOUD_MIME_RE.test(normalized)) {
    return normalized;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return normalized;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDims = [1600, 1280, 1024, 800, 640, 480];
      const qualities = [0.82, 0.72, 0.62, 0.52, 0.42, 0.34];
      for (const maxDim of maxDims) {
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(normalized);
          return;
        }
        ctx.fillStyle = '#0C0C0D';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        for (const q of qualities) {
          const compressed = normalizeImageDataUrlPrefix(canvas.toDataURL('image/jpeg', q));
          if (compressed.length <= maxLength && STRICT_CLOUD_MIME_RE.test(compressed)) {
            resolve(compressed);
            return;
          }
        }
      }
      const fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.width = 400;
      fallbackCanvas.height = Math.max(1, Math.round((img.height / Math.max(1, img.width)) * 400));
      const fctx = fallbackCanvas.getContext('2d');
      if (fctx) {
        fctx.fillStyle = '#0C0C0D';
        fctx.fillRect(0, 0, fallbackCanvas.width, fallbackCanvas.height);
        fctx.drawImage(img, 0, 0, fallbackCanvas.width, fallbackCanvas.height);
        resolve(normalizeImageDataUrlPrefix(fallbackCanvas.toDataURL('image/jpeg', 0.35)));
        return;
      }
      resolve(normalized);
    };
    img.onerror = () => resolve(normalized);
    img.src = normalized;
  });
}

function isInlineImageDataUrl(val?: string): val is string {
  return typeof val === 'string' && /^data:image\//i.test(val.trim());
}

function docToDigitalCard(id: string, data: DocumentData): DigitalCard {
  const now = new Date().toISOString();
  const status = (data.status || 'draft') as DigitalCard['status'];
  return {
    id,
    ownerId: String(data.appOwnerId || data.ownerUid || ''),
    ownerEmail: typeof data.ownerEmail === 'string' ? data.ownerEmail : undefined,
    slug: String(data.slug || id),
    title: String(data.title || 'Digital Card'),
    status,
    isPublic: Boolean(status === 'published'),
    templateId: (data.templateId || 'orange-tech') as DigitalCard['templateId'],
    language: (data.language || 'en') as DigitalCard['language'],
    profile: (data.profile || { fullName: '', jobTitle: '', bio: '' }) as DigitalCard['profile'],
    business: (data.business || { businessName: '', category: 'individual', address: '' }) as DigitalCard['business'],
    contact: (data.contact || { phone: '', whatsapp: '', email: '' }) as DigitalCard['contact'],
    socialLinks: Array.isArray(data.socialLinks) ? data.socialLinks : [],
    sections: Array.isArray(data.sections) ? data.sections : [],
    services: Array.isArray(data.services) ? data.services : [],
    gallery: Array.isArray(data.gallery) ? data.gallery : [],
    agentConfig: data.agentConfig && typeof data.agentConfig === 'object' ? (data.agentConfig as DigitalCard['agentConfig']) : undefined,
    cardType: data.cardType === 'personal' ? 'personal' : 'business',
    linkedCardId: typeof data.linkedCardId === 'string' && data.linkedCardId ? data.linkedCardId : undefined,
    department: typeof data.department === 'string' && data.department ? data.department : undefined,
    nfcLanding:
      data.nfcLanding && typeof data.nfcLanding === 'object'
        ? (data.nfcLanding as DigitalCard['nfcLanding'])
        : undefined,
    personalInfo:
      data.personalInfo && typeof data.personalInfo === 'object'
        ? (data.personalInfo as DigitalCard['personalInfo'])
        : undefined,
    theme: (data.theme || {
      backgroundColor: '#0C0C0D',
      surfaceColor: '#151518',
      textColor: '#FFFFFF',
      accentColor: '#4F46E5',
      borderRadius: 'lg',
      buttonStyle: 'solid',
      fontScale: 'standard',
    }) as DigitalCard['theme'],
    version: typeof data.version === 'number' && data.version >= 1 ? data.version : 1,
    versions: [],
    createdAt: typeof data.createdAtIso === 'string' ? data.createdAtIso : now,
    updatedAt: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : now,
    analytics: data.analytics as DigitalCard['analytics'] | undefined,
  };
}

async function hydrateCardAssets(
  cardId: string,
  card: DigitalCard,
  data: DocumentData,
  opts?: { includePrivate?: boolean },
): Promise<DigitalCard> {
  const needsCoreAssets = Boolean(data.hasProfileAsset || data.hasCoverAsset || data.hasLogoAsset);
  const needsGalleryAssets = Array.isArray(card.gallery) && card.gallery.some((g) => !hasUsableImageUrl(g.imageUrl));
  const needsServiceAssets = Array.isArray(card.services) && card.services.some((s) => !hasUsableImageUrl(s.imageUrl));
  const needsPrivateBackup = Boolean(opts?.includePrivate && card.cardType === 'personal');

  if (!needsCoreAssets && !needsGalleryAssets && !needsServiceAssets && !needsPrivateBackup) {
    return card;
  }

  const next: DigitalCard = {
    ...card,
    profile: { ...card.profile },
    business: { ...card.business },
    services: Array.isArray(card.services) ? card.services.map((s) => ({ ...s })) : [],
    gallery: Array.isArray(card.gallery) ? card.gallery.map((g) => ({ ...g })) : [],
    ...(card.personalInfo ? { personalInfo: { ...card.personalInfo } } : {}),
  };

  if (needsCoreAssets || needsGalleryAssets || needsServiceAssets) {
    const assetMap = new Map<string, string>();
    let assetsReadSucceeded = false;
    try {
      const assetsSnap = await getDocs(collection(db, 'cards', cardId, 'assets'));
      assetsReadSucceeded = true;
      assetsSnap.forEach((assetDoc) => {
        const rawUrl = assetDoc.data()?.dataUrl;
        if (typeof rawUrl === 'string' && /^data:image\//i.test(rawUrl.trim())) {
          assetMap.set(assetDoc.id, normalizeImageDataUrlPrefix(rawUrl));
        }
      });
    } catch {
      // Fallback to targeted gets for core slots if list is unavailable
      const coreSlots: AssetSlot[] = [];
      if (data.hasProfileAsset) coreSlots.push('profile');
      if (data.hasCoverAsset) coreSlots.push('cover');
      if (data.hasLogoAsset) coreSlots.push('logo');
      await Promise.all(
        coreSlots.map(async (slot) => {
          try {
            const snap = await getDoc(doc(db, 'cards', cardId, 'assets', slot));
            if (!snap.exists()) return;
            const rawUrl = snap.data()?.dataUrl;
            if (typeof rawUrl === 'string' && /^data:image\//i.test(rawUrl.trim())) {
              assetMap.set(slot, normalizeImageDataUrlPrefix(rawUrl));
            }
          } catch {
            // Keep metadata card intact even if an individual asset fails to load
          }
        }),
      );
    }

    if (data.hasProfileAsset && assetMap.has('profile')) {
      next.profile.profileImage = assetMap.get('profile');
    }
    if (data.hasCoverAsset && assetMap.has('cover')) {
      next.profile.coverImage = assetMap.get('cover');
    }
    if (data.hasLogoAsset && assetMap.has('logo')) {
      next.business.businessLogo = assetMap.get('logo');
    }
    if (next.services) {
      next.services = next.services.map((svc) => {
        if (hasUsableImageUrl(svc.imageUrl)) {
          return { ...svc, imageUrl: normalizeImageDataUrlPrefix(svc.imageUrl) };
        }
        const slot = `service_${sanitizeAssetItemId(svc.id)}`;
        const restored = assetMap.get(slot);
        return restored ? { ...svc, imageUrl: restored } : svc;
      });
    }
    if (next.gallery) {
      const mapped = next.gallery.map((item) => {
        if (hasUsableImageUrl(item.imageUrl)) {
          return { ...item, imageUrl: normalizeImageDataUrlPrefix(item.imageUrl) };
        }
        const slot = `gallery_${sanitizeAssetItemId(item.id)}`;
        const restored = assetMap.get(slot);
        return restored ? { ...item, imageUrl: restored } : item;
      });
      // Only drop truly missing gallery docs when the full assets collection read succeeded
      next.gallery = assetsReadSucceeded ? mapped.filter((item) => hasUsableImageUrl(item.imageUrl)) : mapped;
    }
  }

  // Strictly owner-only restore for Personal Card hidden fields & document photos
  if (needsPrivateBackup) {
    try {
      const [privateBackupSnap, privateAssetsSnap] = await Promise.all([
        getDoc(doc(db, 'cards', cardId, 'private_backup', 'personal')).catch(() => null),
        getDocs(collection(db, 'cards', cardId, 'private_assets')).catch(() => null),
      ]);

      const docPhotoMap = new Map<string, string>();
      if (privateAssetsSnap) {
        privateAssetsSnap.forEach((docSnap) => {
          const rawUrl = docSnap.data()?.dataUrl;
          if (typeof rawUrl === 'string' && /^data:image\//i.test(rawUrl.trim())) {
            docPhotoMap.set(docSnap.id, normalizeImageDataUrlPrefix(rawUrl));
          }
        });
      }

      if (privateBackupSnap && privateBackupSnap.exists()) {
        const privatePersonal = privateBackupSnap.data()?.personalInfo;
        if (privatePersonal && typeof privatePersonal === 'object') {
          const restoredInfo = { ...(privatePersonal as NonNullable<DigitalCard['personalInfo']>) };
          if (Array.isArray(restoredInfo.documents)) {
            restoredInfo.documents = restoredInfo.documents
              .map((d) => {
                const safeId = sanitizeAssetItemId(d.id);
                const photoUrl = docPhotoMap.get(safeId) || (hasUsableImageUrl(d.imageUrl) ? normalizeImageDataUrlPrefix(d.imageUrl) : '');
                return photoUrl ? { ...d, id: safeId, imageUrl: photoUrl } : null;
              })
              .filter((d): d is NonNullable<typeof d> => d !== null);
          }
          next.personalInfo = {
            ...(next.personalInfo || {}),
            ...restoredInfo,
          };
        }
      }
    } catch {
      // Owner-only private backup is best-effort; keep public metadata intact
    }
  }

  return next;
}

export function isCloudSyncActive(): boolean {
  return isVerifiedFirebaseUser();
}

export async function syncUserProfileToCloud(user: UserAccount): Promise<void> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return;
  const uid = auth.currentUser.uid;
  const email = auth.currentUser.email!;
  const ref = doc(db, 'users', uid);

  try {
    const existing = await getDoc(ref);
    const safeAvatar =
      user.avatarUrl && user.avatarUrl.startsWith('https://') ? user.avatarUrl.slice(0, 512) : undefined;
    const base = stripUndefined({
      fullName: (user.fullName || email.split('@')[0]).slice(0, 100),
      phone: user.phone ? user.phone.slice(0, 32) : undefined,
      businessName: user.businessName ? user.businessName.slice(0, 120) : undefined,
      preferredLanguage: user.preferredLanguage === 'hi' ? 'hi' : 'en',
      avatarUrl: safeAvatar,
      updatedAt: serverTimestamp(),
    });

    if (existing.exists()) {
      await updateDoc(ref, base);
    } else {
      await setDoc(ref, {
        uid,
        email: email.slice(0, 120),
        ...base,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    // Log structured context without blocking core login flow
    console.warn('Cloud user profile sync skipped:', err instanceof Error ? err.message : String(err));
  }
}

export async function saveCardToCloud(card: DigitalCard): Promise<'synced' | 'partial' | 'no_cloud_auth'> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => {});
  }
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return 'no_cloud_auth';
  const uid = auth.currentUser.uid;
  const email = auth.currentUser.email!;
  const cardId = sanitizeCardId(card.id);
  const cardRef = doc(db, 'cards', cardId);

  const profileImageRaw = card.profile.profileImage;
  const coverImageRaw = card.profile.coverImage;
  const businessLogoRaw = card.business.businessLogo;

  const hasProfileInline = isInlineImageDataUrl(profileImageRaw);
  const hasCoverInline = isInlineImageDataUrl(coverImageRaw);
  const hasLogoInline = isInlineImageDataUrl(businessLogoRaw);

  const cleanProfile = { ...(card.profile || { fullName: 'Card Owner', jobTitle: '', bio: '' }) };
  if (hasProfileInline) delete cleanProfile.profileImage;
  if (hasCoverInline) delete cleanProfile.coverImage;
  else if (coverImageRaw !== undefined) cleanProfile.coverImage = coverImageRaw;

  const cleanBusiness = { ...(card.business || { businessName: '', category: 'individual', address: '' }) };
  if (hasLogoInline) delete cleanBusiness.businessLogo;

  const cleanContact = { ...(card.contact || { phone: '', whatsapp: '', email }) };
  const cleanTheme = card.theme
    ? { ...card.theme }
    : {
        backgroundColor: '#0C0C0D',
        surfaceColor: '#151518',
        textColor: '#FFFFFF',
        accentColor: '#4F46E5',
        borderRadius: 'lg' as const,
        buttonStyle: 'solid' as const,
        fontScale: 'standard' as const,
      };

  const rawServices = Array.isArray(card.services) ? card.services.slice(0, 30) : [];
  const rawGallery = Array.isArray(card.gallery) ? card.gallery.slice(0, 24) : [];

  const serviceAssetsToUpload: Array<{ slot: string; dataUrl: string }> = [];
  const cleanServices = rawServices.map((svc) => {
    const safeId = sanitizeAssetItemId(svc.id);
    if (isInlineImageDataUrl(svc.imageUrl)) {
      serviceAssetsToUpload.push({ slot: `service_${safeId}`, dataUrl: svc.imageUrl });
      return stripUndefined({ ...svc, id: safeId, imageUrl: '' });
    }
    return stripUndefined({ ...svc, id: safeId });
  });

  const galleryAssetsToUpload: Array<{ slot: string; dataUrl: string }> = [];
  const cleanGallery = rawGallery.map((item) => {
    const safeId = sanitizeAssetItemId(item.id);
    if (isInlineImageDataUrl(item.imageUrl)) {
      galleryAssetsToUpload.push({ slot: `gallery_${safeId}`, dataUrl: item.imageUrl });
      return stripUndefined({ ...item, id: safeId, imageUrl: '' });
    }
    return stripUndefined({ ...item, id: safeId });
  });

  const nowIso = new Date().toISOString();
  const status = ['draft', 'published', 'unpublished', 'expired', 'archived'].includes(card.status)
    ? card.status
    : 'draft';
  const safeUpdatedIso = (card.updatedAt || nowIso).slice(0, 64);
  const safeCreatedIso = (card.createdAt || nowIso).slice(0, 64);

  try {
    let existsInCloud = false;
    let effectiveOwnerUid = uid;
    let existingCloudData: DocumentData | null = null;

    try {
      const snap = await getDoc(cardRef);
      existsInCloud = snap.exists();
      if (existsInCloud) {
        existingCloudData = snap.data() || null;
        effectiveOwnerUid = String(existingCloudData?.ownerUid || uid);
      }
    } catch {
      // Proceed cleanly as create if pre-check is blocked on missing doc
      existsInCloud = false;
    }

    // Preserve asset flags if a save arrives without hydrated image strings (undefined)
    const preserveProfileFlag = profileImageRaw === undefined && Boolean(existingCloudData?.hasProfileAsset);
    const preserveCoverFlag = coverImageRaw === undefined && Boolean(existingCloudData?.hasCoverAsset);
    const preserveLogoFlag = businessLogoRaw === undefined && Boolean(existingCloudData?.hasLogoAsset);

    const hasProfileAsset = hasProfileInline || preserveProfileFlag;
    const hasCoverAsset = hasCoverInline || preserveCoverFlag;
    const hasLogoAsset = hasLogoInline || preserveLogoFlag;

    const corePayload = stripUndefined({
      slug: sanitizeSlug(card.slug),
      title: (card.title || cleanProfile.fullName || 'Digital Card').trim().slice(0, 160) || 'Digital Card',
      status,
      isPublic: status === 'published',
      templateId: (card.templateId || 'orange-tech').slice(0, 64),
      language: ['en', 'hi', 'bilingual'].includes(card.language) ? card.language : 'en',
      profile: cleanProfile,
      business: cleanBusiness,
      contact: cleanContact,
      socialLinks: Array.isArray(card.socialLinks) ? card.socialLinks.slice(0, 30) : [],
      sections: Array.isArray(card.sections) ? card.sections.slice(0, 30) : [],
      services: cleanServices,
      gallery: cleanGallery,
      agentConfig: card.agentConfig ? stripUndefined(card.agentConfig) : undefined,
      cardType: card.cardType === 'personal' ? 'personal' : 'business',
      linkedCardId:
        typeof card.linkedCardId === 'string' && card.linkedCardId.trim()
          ? card.linkedCardId.trim().slice(0, 128)
          : undefined,
      department:
        typeof card.department === 'string' && card.department.trim()
          ? card.department.trim().slice(0, 60)
          : undefined,
      nfcLanding: card.nfcLanding ? stripUndefined(card.nfcLanding) : undefined,
      personalInfo: card.personalInfo
        ? stripUndefined(
            projectPersonalInfoForPublic({
              ...card.personalInfo,
              documents: [], // Keep sensitive document photos strictly in owner-only private_assets
            })?.cardPersonal || {},
          )
        : undefined,
      theme: cleanTheme,
      hasProfileAsset,
      hasCoverAsset,
      hasLogoAsset,
      version: Math.max(1, Number(card.version) || 1),
      analytics: card.analytics ? stripUndefined(card.analytics) : undefined,
      updatedAtIso: safeUpdatedIso,
      updatedAt: serverTimestamp(),
    });

    if (existsInCloud) {
      if (effectiveOwnerUid === uid) {
        await updateDoc(cardRef, corePayload);
      } else if (email.toLowerCase() === 'nesorx.ai@gmail.com') {
        await updateDoc(cardRef, {
          status,
          isPublic: status === 'published',
          version: Math.max(1, Number(card.version) || 1),
          updatedAtIso: safeUpdatedIso,
          updatedAt: serverTimestamp(),
        });
      } else {
        return 'no_cloud_auth';
      }
    } else {
      await setDoc(cardRef, {
        id: cardId,
        ownerUid: uid,
        ownerEmail: email.slice(0, 120),
        appOwnerId: (card.ownerId || uid).slice(0, 128),
        ...corePayload,
        createdAtIso: safeCreatedIso,
        createdAt: serverTimestamp(),
      });
    }

    const failedSlots: string[] = [];

    // Retry wrapper so transient network blips never silently drop card images
    const writeWithRetry = async (fn: () => Promise<void>, label: string): Promise<boolean> => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          await fn();
          return true;
        } catch (err) {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 350));
          } else {
            console.warn(
              `Cloud asset sync failed (${label}):`,
              err instanceof Error ? err.message : String(err),
            );
          }
        }
      }
      return false;
    };

    const uploadAsset = async (
      slot: string,
      rawUrl: string | undefined,
      shouldKeep: boolean,
      preserveExisting: boolean,
    ) => {
      const assetRef = doc(db, 'cards', cardId, 'assets', slot);
      if (!shouldKeep) {
        // Never delete an existing cloud asset during an unhydrated partial save
        if (preserveExisting || rawUrl === undefined) return;
        await deleteDoc(assetRef).catch(() => {});
        return;
      }
      if (!rawUrl) return;
      const compact = await shrinkDataUrlForCloud(rawUrl);
      if (!STRICT_CLOUD_MIME_RE.test(compact) || compact.length > 920_000) {
        console.warn(`Cloud asset skipped (${slot}): unsupported format or size ${compact.length}`);
        failedSlots.push(slot);
        return;
      }
      const ok = await writeWithRetry(
        () =>
          setDoc(assetRef, {
            slot,
            ownerUid: effectiveOwnerUid,
            dataUrl: compact,
            updatedAt: serverTimestamp(),
          }),
        slot,
      );
      if (!ok) failedSlots.push(slot);
    };

    const activeDynamicSlots = new Set<string>([
      ...serviceAssetsToUpload.map((a) => a.slot),
      ...galleryAssetsToUpload.map((a) => a.slot),
    ]);

    const uploadTasks: Promise<void>[] = [
      uploadAsset('profile', profileImageRaw, hasProfileInline, preserveProfileFlag),
      uploadAsset('cover', coverImageRaw, hasCoverInline, preserveCoverFlag),
      uploadAsset('logo', businessLogoRaw, hasLogoInline, preserveLogoFlag),
      ...serviceAssetsToUpload.map((a) => uploadAsset(a.slot, a.dataUrl, true, false)),
      ...galleryAssetsToUpload.map((a) => uploadAsset(a.slot, a.dataUrl, true, false)),
    ];

    // Strictly owner-only backup for Personal Card hidden fields & document photos
    const activePrivateDocIds = new Set<string>();
    if (card.cardType === 'personal' && card.personalInfo && effectiveOwnerUid === uid) {
      const rawDocs = Array.isArray(card.personalInfo.documents) ? card.personalInfo.documents.slice(0, 8) : [];
      const docMetaList: Array<{ id: string; label: string; imageUrl: string; visibility: NonNullable<DigitalCard['personalInfo']>['documents'] extends Array<infer D> | undefined ? D extends { visibility: infer V } ? V : 'pin_locked' : 'pin_locked' }> = [];

      for (const docItem of rawDocs) {
        if (!docItem) continue;
        const safeDocId = sanitizeAssetItemId(docItem.id);
        if (isInlineImageDataUrl(docItem.imageUrl)) {
          activePrivateDocIds.add(safeDocId);
          docMetaList.push({
            id: safeDocId,
            label: docItem.label || 'ID Document',
            imageUrl: '', // stored in private_assets/{safeDocId}
            visibility: docItem.visibility || 'pin_locked',
          });
          uploadTasks.push(
            (async () => {
              const compact = await shrinkDataUrlForCloud(docItem.imageUrl);
              if (!STRICT_CLOUD_MIME_RE.test(compact) || compact.length > 920_000) {
                failedSlots.push(`private_asset_${safeDocId}`);
                return;
              }
              const ok = await writeWithRetry(
                () =>
                  setDoc(doc(db, 'cards', cardId, 'private_assets', safeDocId), {
                    docId: safeDocId,
                    ownerUid: uid,
                    dataUrl: compact,
                    updatedAt: serverTimestamp(),
                  }),
                `private_asset_${safeDocId}`,
              );
              if (!ok) failedSlots.push(`private_asset_${safeDocId}`);
            })(),
          );
        } else if (hasUsableImageUrl(docItem.imageUrl)) {
          docMetaList.push({
            id: safeDocId,
            label: docItem.label || 'ID Document',
            imageUrl: docItem.imageUrl,
            visibility: docItem.visibility || 'pin_locked',
          });
        }
      }

      const personalBackupCopy = stripUndefined({
        ...card.personalInfo,
        emergencyPinHash: undefined, // Never write password/PIN hashes to Firestore
        documents: docMetaList,
      });

      uploadTasks.push(
        (async () => {
          const ok = await writeWithRetry(
            () =>
              setDoc(doc(db, 'cards', cardId, 'private_backup', 'personal'), {
                ownerUid: uid,
                personalInfo: personalBackupCopy,
                updatedAt: serverTimestamp(),
              }),
            'private_backup_personal',
          );
          if (!ok) failedSlots.push('private_backup_personal');
        })(),
      );
    }

    await Promise.all(uploadTasks);

    // Only clean up orphaned gallery/service/private asset docs when all uploads succeeded
    if (failedSlots.length === 0) {
      try {
        const existingAssets = await getDocs(collection(db, 'cards', cardId, 'assets'));
        const deletions: Promise<void>[] = [];
        existingAssets.forEach((assetDoc) => {
          const slot = assetDoc.id;
          if ((slot.startsWith('gallery_') || slot.startsWith('service_')) && !activeDynamicSlots.has(slot)) {
            deletions.push(deleteDoc(doc(db, 'cards', cardId, 'assets', slot)).catch(() => {}));
          }
        });
        if (deletions.length > 0) await Promise.all(deletions);
      } catch {
        // Ignore cleanup failures cleanly
      }

      if (card.cardType === 'personal' && effectiveOwnerUid === uid) {
        try {
          const existingPrivateAssets = await getDocs(collection(db, 'cards', cardId, 'private_assets'));
          const deletions: Promise<void>[] = [];
          existingPrivateAssets.forEach((docSnap) => {
            if (!activePrivateDocIds.has(docSnap.id)) {
              deletions.push(deleteDoc(doc(db, 'cards', cardId, 'private_assets', docSnap.id)).catch(() => {}));
            }
          });
          if (deletions.length > 0) await Promise.all(deletions);
        } catch {
          // Ignore cleanup failures cleanly
        }
      }
    }

    return failedSlots.length > 0 ? 'partial' : 'synced';
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `cards/${cardId}`);
  }
}

export async function updateCardStatusInCloud(
  cardIdRaw: string,
  status: DigitalCard['status'],
  version?: number,
): Promise<void> {
  if (!isVerifiedFirebaseUser()) return;
  const cardId = sanitizeCardId(cardIdRaw);
  const cardRef = doc(db, 'cards', cardId);
  try {
    const snap = await getDoc(cardRef);
    if (!snap.exists()) return;
    await updateDoc(cardRef, {
      status,
      isPublic: status === 'published',
      version: Math.max(1, Number(version ?? snap.data()?.version ?? 1) + 1),
      updatedAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cards/${cardId}`);
  }
}

export async function deleteCardFromCloud(cardIdRaw: string): Promise<void> {
  if (!isVerifiedFirebaseUser()) return;
  const cardId = sanitizeCardId(cardIdRaw);
  try {
    const assetDeletes: Promise<void>[] = [
      ...VALID_ASSET_SLOTS.map((slot) => deleteDoc(doc(db, 'cards', cardId, 'assets', slot)).catch(() => {})),
      deleteDoc(doc(db, 'cards', cardId, 'private_backup', 'personal')).catch(() => {}),
    ];
    try {
      const existingAssets = await getDocs(collection(db, 'cards', cardId, 'assets'));
      existingAssets.forEach((assetDoc) => {
        assetDeletes.push(deleteDoc(doc(db, 'cards', cardId, 'assets', assetDoc.id)).catch(() => {}));
      });
    } catch {
      // Fallback already deletes core slots
    }
    try {
      const existingPrivateAssets = await getDocs(collection(db, 'cards', cardId, 'private_assets'));
      existingPrivateAssets.forEach((docSnap) => {
        assetDeletes.push(deleteDoc(doc(db, 'cards', cardId, 'private_assets', docSnap.id)).catch(() => {}));
      });
    } catch {
      // Ignore if owner-only private assets do not exist or caller is admin
    }
    await Promise.all(assetDeletes);
    await deleteDoc(doc(db, 'cards', cardId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cards/${cardId}`);
  }
}

export async function loadMyCardsFromCloud(): Promise<DigitalCard[]> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return [];
  const uid = auth.currentUser.uid;
  try {
    const q = query(collection(db, 'cards'), where('ownerUid', '==', uid), limit(100));
    const snap = await getDocs(q);
    const results = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data();
        const card = docToDigitalCard(d.id, data);
        return hydrateCardAssets(d.id, card, data, { includePrivate: true });
      }),
    );
    return results.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cards');
  }
}

export async function loadAllCardsFromCloudForAdmin(): Promise<DigitalCard[]> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return [];
  if ((auth.currentUser.email || '').toLowerCase() !== 'nesorx.ai@gmail.com') return [];
  try {
    const q = query(collection(db, 'cards'), limit(200));
    const snap = await getDocs(q);
    const hydrated: DigitalCard[] = [];
    const docs = snap.docs;
    // Hydrate public card assets in parallel batches of 8 so Admin restore NEVER overwrites images with blanks
    for (let i = 0; i < docs.length; i += 8) {
      const batch = docs.slice(i, i + 8);
      const batchResults = await Promise.all(
        batch.map(async (d) => {
          const data = d.data();
          const card = docToDigitalCard(d.id, data);
          return hydrateCardAssets(d.id, card, data, { includePrivate: false });
        }),
      );
      hydrated.push(...batchResults);
    }
    return hydrated.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cards');
  }
}

export async function loadPublicCardBySlugFromCloud(slugRaw: string): Promise<DigitalCard | null> {
  const cleanSlug = sanitizeSlug(slugRaw);
  try {
    const q = query(
      collection(db, 'cards'),
      where('slug', '==', cleanSlug),
      where('status', '==', 'published'),
      where('isPublic', '==', true),
      limit(1),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const docSnap = snap.docs[0];
    const data = docSnap.data();
    const card = docToDigitalCard(docSnap.id, data);
    const safeCard = card.personalInfo
      ? {
          ...card,
          personalInfo: projectPersonalInfoForPublic(card.personalInfo)?.cardPersonal,
        }
      : card;
    return hydrateCardAssets(docSnap.id, safeCard, data);
  } catch (err) {
    console.warn('Public cloud card lookup failed:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export function mergeCardsByNewest(serverCards: DigitalCard[], cloudCards: DigitalCard[]): DigitalCard[] {
  const byId = new Map<string, DigitalCard>();
  for (const c of serverCards) {
    byId.set(c.id, c);
  }
  for (const cloud of cloudCards) {
    const existing = byId.get(cloud.id);
    if (!existing) {
      byId.set(cloud.id, cloud);
      continue;
    }
    const cloudTime = Date.parse(cloud.updatedAt) || 0;
    const serverTime = Date.parse(existing.updatedAt) || 0;
    if (cloudTime >= serverTime) {
      byId.set(cloud.id, mergeCardSafely(existing, cloud));
    } else {
      // Backfill any missing images/personal fields from cloud without reverting newer server metadata
      byId.set(cloud.id, mergeCardSafely(cloud, existing));
    }
  }
  return Array.from(byId.values()).sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
}

export async function reconcileUserCards(serverCards: DigitalCard[]): Promise<DigitalCard[]> {
  if (!isVerifiedFirebaseUser()) return serverCards;
  try {
    const cloudCards = await loadMyCardsFromCloud();
    const serverById = new Map(serverCards.map((c) => [c.id, c]));
    const cloudById = new Map(cloudCards.map((c) => [c.id, c]));

    // 1. Hydrate cloud-only, newer cloud, or image-richer cloud cards back into Express
    const toHydrateOnServer = cloudCards.filter((cc) => {
      const sc = serverById.get(cc.id);
      if (!sc) return true;
      return (
        (Date.parse(cc.updatedAt) || 0) > (Date.parse(sc.updatedAt) || 0) ||
        cardHasMissingAssetsInCloud(cc, sc)
      );
    });
    if (toHydrateOnServer.length > 0) {
      await api.syncCards(toHydrateOnServer).catch(() => {});
    }

    // 2. Back up any server-only, newer server, or asset-missing-in-cloud cards into Firestore
    const toBackupInCloud = serverCards.filter((sc) => {
      const cc = cloudById.get(sc.id);
      if (!cc) return true;
      return (
        (Date.parse(sc.updatedAt) || 0) > (Date.parse(cc.updatedAt) || 0) ||
        cardHasMissingAssetsInCloud(sc, cc)
      );
    });
    if (toBackupInCloud.length > 0) {
      await Promise.allSettled(toBackupInCloud.map((c) => saveCardToCloud(c)));
    }

    return mergeCardsByNewest(serverCards, cloudCards);
  } catch (err) {
    console.warn('Card cloud reconcile warning:', err instanceof Error ? err.message : String(err));
    return serverCards;
  }
}

export async function saveCardMessageToCloud(
  cardIdRaw: string,
  payload: {
    id: string;
    cardSlug: string;
    cardTitle: string;
    senderName: string;
    senderPhone: string;
    senderEmail?: string;
    message: string;
  },
): Promise<void> {
  const cardId = sanitizeCardId(cardIdRaw);
  const messageId = sanitizeCardId(payload.id);
  try {
    const cardSnap = await getDoc(doc(db, 'cards', cardId));
    if (!cardSnap.exists()) return;
    const cardData = cardSnap.data();
    if (cardData.status !== 'published' || cardData.isPublic !== true) return;
    await setDoc(
      doc(db, 'cards', cardId, 'messages', messageId),
      stripUndefined({
        id: messageId,
        cardId,
        cardSlug: sanitizeSlug(payload.cardSlug),
        cardTitle: payload.cardTitle.slice(0, 160),
        ownerUid: String(cardData.ownerUid),
        appOwnerId: String(cardData.appOwnerId || cardData.ownerUid),
        senderName: payload.senderName.trim().slice(0, 100),
        senderPhone: payload.senderPhone.trim().slice(0, 30),
        senderEmail: payload.senderEmail ? payload.senderEmail.trim().slice(0, 120) : undefined,
        message: payload.message.trim().slice(0, 2000),
        read: false,
        createdAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    console.warn('Cloud message copy skipped:', err instanceof Error ? err.message : String(err));
  }
}

export async function loadMyMessagesFromCloud(cards: DigitalCard[]): Promise<CardMessage[]> {
  if (!isVerifiedFirebaseUser() || cards.length === 0) return [];
  const all: CardMessage[] = [];
  await Promise.all(
    cards.slice(0, 20).map(async (card) => {
      try {
        const q = query(collection(db, 'cards', sanitizeCardId(card.id), 'messages'), limit(50));
        const snap = await getDocs(q);
        for (const d of snap.docs) {
          const data = d.data();
          all.push({
            id: d.id,
            cardId: String(data.cardId || card.id),
            cardSlug: String(data.cardSlug || card.slug),
            cardTitle: String(data.cardTitle || card.title),
            ownerId: String(data.appOwnerId || card.ownerId),
            senderName: String(data.senderName || ''),
            senderPhone: String(data.senderPhone || ''),
            senderEmail: typeof data.senderEmail === 'string' ? data.senderEmail : undefined,
            message: String(data.message || ''),
            read: Boolean(data.read),
            createdAt: typeof data.createdAtIso === 'string' ? data.createdAtIso : new Date().toISOString(),
          });
        }
      } catch {
        // Ignore if card doc isn't in cloud yet
      }
    }),
  );
  return all.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
}

export async function markMessageReadInCloud(cardIdRaw: string, messageIdRaw: string): Promise<void> {
  if (!isVerifiedFirebaseUser()) return;
  try {
    await updateDoc(doc(db, 'cards', sanitizeCardId(cardIdRaw), 'messages', sanitizeCardId(messageIdRaw)), {
      read: true,
    });
  } catch {
    // Non-fatal if message only existed locally
  }
}

export async function deleteMessageInCloud(cardIdRaw: string, messageIdRaw: string): Promise<void> {
  if (!isVerifiedFirebaseUser()) return;
  try {
    await deleteDoc(doc(db, 'cards', sanitizeCardId(cardIdRaw), 'messages', sanitizeCardId(messageIdRaw)));
  } catch {
    // Non-fatal if message only existed locally
  }
}

export async function saveOrderToCloud(order: OrderRecord): Promise<void> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return;
  const uid = auth.currentUser.uid;
  const orderId = sanitizeCardId(order.id);
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'orders', orderId),
      stripUndefined({
        id: orderId,
        ownerUid: uid,
        customerId: order.customerId.slice(0, 128),
        customerName: order.customerName.slice(0, 120),
        productId: order.productId.slice(0, 128),
        productName: order.productName.slice(0, 160),
        quantity: order.quantity,
        unitPriceMinor: order.unitPriceMinor,
        totalPriceMinor: order.totalPriceMinor,
        currency: 'INR',
        status: order.status,
        paymentStatus: order.paymentStatus,
        shippingAddress: order.shippingAddress.slice(0, 500),
        notes: order.notes ? order.notes.slice(0, 500) : undefined,
        history: (order.history || []).slice(0, 50),
        createdAtIso: order.createdAt || nowIso,
        updatedAtIso: order.updatedAt || nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    console.warn('Order cloud backup skipped:', err instanceof Error ? err.message : String(err));
  }
}

export async function saveSupportTicketToCloud(ticket: SupportTicket): Promise<void> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return;
  const uid = auth.currentUser.uid;
  const ticketId = sanitizeCardId(ticket.id);
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'support_tickets', ticketId),
      stripUndefined({
        id: ticketId,
        ownerUid: uid,
        customerId: ticket.customerId.slice(0, 128),
        customerName: ticket.customerName.slice(0, 120),
        category: ticket.category,
        priority: ticket.priority,
        subject: ticket.subject.slice(0, 200),
        description: ticket.description.slice(0, 3000),
        status: ticket.status,
        replies: (ticket.replies || []).slice(0, 100),
        createdAtIso: ticket.createdAt || nowIso,
        updatedAtIso: ticket.updatedAt || nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    console.warn('Support ticket cloud backup skipped:', err instanceof Error ? err.message : String(err));
  }
}

export async function saveUpgradeRequestToCloud(req: UpgradeRequest): Promise<void> {
  const reqId = sanitizeCardId(req.id);
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'upgrade_requests', reqId),
      stripUndefined({
        id: reqId,
        customerId: req.customerId ? req.customerId.slice(0, 128) : undefined,
        name: req.name.trim().slice(0, 100),
        email: req.email.trim().slice(0, 120),
        phone: req.phone.trim().slice(0, 24),
        planId: req.planId,
        billingCycle: req.billingCycle,
        amountInr: req.amountInr,
        note: req.note ? req.note.trim().slice(0, 500) : undefined,
        status: 'pending',
        createdAtIso: (req.createdAt || nowIso).slice(0, 64),
        updatedAtIso: (req.updatedAt || nowIso).slice(0, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (err) {
    console.warn('Upgrade request cloud backup skipped:', err instanceof Error ? err.message : String(err));
  }
}

export async function loadAllUpgradeRequestsFromCloudForAdmin(): Promise<UpgradeRequest[]> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return [];
  if ((auth.currentUser.email || '').toLowerCase() !== 'nesorx.ai@gmail.com') return [];
  try {
    const q = query(collection(db, 'upgrade_requests'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const now = new Date().toISOString();
        return {
          id: d.id,
          customerId: typeof data.customerId === 'string' ? data.customerId : undefined,
          name: String(data.name || ''),
          email: String(data.email || ''),
          phone: String(data.phone || ''),
          planId: (data.planId || 'pro') as UpgradeRequest['planId'],
          billingCycle: (data.billingCycle || 'monthly') as UpgradeRequest['billingCycle'],
          amountInr: Number(data.amountInr) || 0,
          note: typeof data.note === 'string' ? data.note : undefined,
          status: (data.status || 'pending') as UpgradeRequest['status'],
          adminNote: typeof data.adminNote === 'string' ? data.adminNote : undefined,
          paymentRef: typeof data.paymentRef === 'string' ? data.paymentRef : undefined,
          createdAt: typeof data.createdAtIso === 'string' ? data.createdAtIso : now,
          updatedAt: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : now,
        };
      })
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  } catch (err) {
    console.warn('Admin upgrade cloud fetch skipped:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

export interface CloudUserProfileRecord {
  uid: string;
  email: string;
  fullName: string;
  phone?: string;
  businessName?: string;
  preferredLanguage?: 'en' | 'hi';
  avatarUrl?: string;
  createdAt?: string;
  lastLoginAt?: string;
}

export async function loadAllUsersFromCloudForAdmin(): Promise<CloudUserProfileRecord[]> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return [];
  if ((auth.currentUser.email || '').toLowerCase() !== 'nesorx.ai@gmail.com') return [];
  try {
    const q = query(collection(db, 'users'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdAtTs = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : undefined;
      const updatedAtTs = data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : undefined;
      return {
        uid: String(data.uid || d.id),
        email: String(data.email || ''),
        fullName: String(data.fullName || ''),
        phone: typeof data.phone === 'string' ? data.phone : undefined,
        businessName: typeof data.businessName === 'string' ? data.businessName : undefined,
        preferredLanguage: data.preferredLanguage === 'hi' ? 'hi' : 'en',
        avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : undefined,
        createdAt: createdAtTs,
        lastLoginAt: updatedAtTs || createdAtTs,
      };
    });
  } catch (err) {
    console.warn('Admin users cloud fetch skipped:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

export async function updateUpgradeRequestStatusInCloud(
  reqIdRaw: string,
  status: UpgradeRequest['status'],
  adminNote?: string,
  paymentRef?: string,
): Promise<void> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return;
  if ((auth.currentUser.email || '').toLowerCase() !== 'nesorx.ai@gmail.com') return;
  const reqId = sanitizeCardId(reqIdRaw);
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    };
    if (adminNote !== undefined) payload.adminNote = adminNote.slice(0, 500);
    if (paymentRef !== undefined && paymentRef.trim()) payload.paymentRef = paymentRef.trim().slice(0, 120);
    await updateDoc(doc(db, 'upgrade_requests', reqId), payload);
  } catch (err) {
    console.warn('Upgrade status cloud update skipped:', err instanceof Error ? err.message : String(err));
  }
}

export async function saveSubscriptionGrantToCloud(grant: SubscriptionGrant): Promise<boolean> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => {});
  }
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return false;
  if ((auth.currentUser.email || '').toLowerCase() !== 'nesorx.ai@gmail.com') return false;
  const grantId = sanitizeCardId(grant.id);
  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, 'subscription_grants', grantId),
      stripUndefined({
        id: grantId,
        customerEmail: grant.customerEmail.trim().toLowerCase().slice(0, 120),
        planId: grant.planId,
        billingCycle: grant.billingCycle,
        status: grant.status || 'active',
        paymentMethod: grant.paymentMethod || 'whatsapp',
        paymentRef: grant.paymentRef ? grant.paymentRef.trim().slice(0, 80) : undefined,
        amountInr: grant.amountInr !== undefined ? Math.max(0, Number(grant.amountInr) || 0) : undefined,
        startedAt: (grant.startedAt || nowIso).slice(0, 64),
        expiresAt: (grant.expiresAt || nowIso).slice(0, 64),
        activatedBy: grant.activatedBy ? grant.activatedBy.slice(0, 120) : undefined,
        updatedAtIso: (grant.updatedAt || nowIso).slice(0, 64),
        updatedAt: serverTimestamp(),
      }),
    );
    return true;
  } catch (err) {
    console.warn('Subscription grant cloud write failed:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function loadMySubscriptionGrantFromCloud(): Promise<SubscriptionGrant | null> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => {});
  }
  if (!isVerifiedFirebaseUser() || !auth.currentUser?.email) return null;
  const email = auth.currentUser.email.trim().toLowerCase();
  try {
    const q = query(
      collection(db, 'subscription_grants'),
      where('customerEmail', '==', email),
      limit(10),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const grants: SubscriptionGrant[] = snap.docs
      .map((d) => {
        const data = d.data();
        const now = new Date().toISOString();
        const status: SubscriptionGrant['status'] =
          data.status === 'expired' || data.status === 'cancelled' ? data.status : 'active';
        return {
          id: d.id,
          customerEmail: String(data.customerEmail || email).toLowerCase(),
          planId: (data.planId || 'pro') as PlanId,
          billingCycle: (data.billingCycle === 'yearly' ? 'yearly' : 'monthly') as BillingCycle,
          status,
          paymentMethod: (data.paymentMethod === 'manual_upi' ? 'manual_upi' : 'whatsapp') as
            | 'whatsapp'
            | 'manual_upi',
          paymentRef: typeof data.paymentRef === 'string' ? data.paymentRef : undefined,
          amountInr: typeof data.amountInr === 'number' ? data.amountInr : undefined,
          startedAt: typeof data.startedAt === 'string' ? data.startedAt : now,
          expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : now,
          activatedBy: typeof data.activatedBy === 'string' ? data.activatedBy : undefined,
          updatedAt: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : now,
        };
      })
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
    return grants[0] || null;
  } catch (err) {
    console.warn('Subscription grant cloud fetch skipped:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function loadAllSubscriptionGrantsFromCloudForAdmin(): Promise<SubscriptionGrant[]> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => {});
  }
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return [];
  if ((auth.currentUser.email || '').toLowerCase() !== 'nesorx.ai@gmail.com') return [];
  try {
    const q = query(collection(db, 'subscription_grants'), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const now = new Date().toISOString();
        const status: SubscriptionGrant['status'] =
          data.status === 'expired' || data.status === 'cancelled' ? data.status : 'active';
        return {
          id: d.id,
          customerEmail: String(data.customerEmail || '').toLowerCase(),
          planId: (data.planId || 'pro') as PlanId,
          billingCycle: (data.billingCycle === 'yearly' ? 'yearly' : 'monthly') as BillingCycle,
          status,
          paymentMethod: (data.paymentMethod === 'manual_upi' ? 'manual_upi' : 'whatsapp') as
            | 'whatsapp'
            | 'manual_upi',
          paymentRef: typeof data.paymentRef === 'string' ? data.paymentRef : undefined,
          amountInr: typeof data.amountInr === 'number' ? data.amountInr : undefined,
          startedAt: typeof data.startedAt === 'string' ? data.startedAt : now,
          expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : now,
          activatedBy: typeof data.activatedBy === 'string' ? data.activatedBy : undefined,
          updatedAt: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : now,
        };
      })
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  } catch (err) {
    console.warn('Admin subscription grant cloud fetch skipped:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

export function mergeUpgradeRequestsByNewest(
  serverReqs: UpgradeRequest[],
  cloudReqs: UpgradeRequest[],
): UpgradeRequest[] {
  const byId = new Map<string, UpgradeRequest>();
  for (const r of serverReqs) byId.set(r.id, r);
  for (const c of cloudReqs) {
    const existing = byId.get(c.id);
    if (!existing) {
      byId.set(c.id, c);
      continue;
    }
    const cTime = Date.parse(c.updatedAt) || 0;
    const sTime = Date.parse(existing.updatedAt) || 0;
    if (cTime > sTime) byId.set(c.id, c);
  }
  return Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0),
  );
}

function docToOrderRecord(id: string, data: DocumentData): OrderRecord {
  const now = new Date().toISOString();
  return {
    id,
    customerId: String(data.customerId || data.ownerUid || ''),
    customerName: String(data.customerName || 'Customer'),
    productId: String(data.productId || 'custom'),
    productName: String(data.productName || 'NFC Card'),
    quantity: Number(data.quantity) || 1,
    unitPriceMinor: Number(data.unitPriceMinor) || 0,
    totalPriceMinor: Number(data.totalPriceMinor) || 0,
    currency: 'INR',
    status: (data.status || 'pending') as OrderRecord['status'],
    paymentStatus: (data.paymentStatus || 'unpaid') as OrderRecord['paymentStatus'],
    shippingAddress: String(data.shippingAddress || ''),
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    history: Array.isArray(data.history) ? data.history : [],
    createdAt: typeof data.createdAtIso === 'string' ? data.createdAtIso : now,
    updatedAt: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : now,
  };
}

function docToSupportTicket(id: string, data: DocumentData): SupportTicket {
  const now = new Date().toISOString();
  return {
    id,
    customerId: String(data.customerId || data.ownerUid || ''),
    customerName: String(data.customerName || 'Customer'),
    category: (data.category || 'general') as SupportTicket['category'],
    priority: (data.priority || 'medium') as SupportTicket['priority'],
    subject: String(data.subject || 'Support Request'),
    description: String(data.description || ''),
    status: (data.status || 'open') as SupportTicket['status'],
    replies: Array.isArray(data.replies) ? data.replies : [],
    createdAt: typeof data.createdAtIso === 'string' ? data.createdAtIso : now,
    updatedAt: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : now,
  };
}

export function mergeRecordsByNewest<T extends { id: string; updatedAt: string; createdAt?: string }>(
  serverItems: T[],
  cloudItems: T[],
): T[] {
  const byId = new Map<string, T>();
  for (const item of serverItems) byId.set(item.id, item);
  for (const cloud of cloudItems) {
    const existing = byId.get(cloud.id);
    if (!existing) {
      byId.set(cloud.id, cloud);
      continue;
    }
    const cTime = Date.parse(cloud.updatedAt) || 0;
    const sTime = Date.parse(existing.updatedAt) || 0;
    if (cTime > sTime) byId.set(cloud.id, cloud);
  }
  return Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.createdAt || b.updatedAt) || 0) - (Date.parse(a.createdAt || a.updatedAt) || 0),
  );
}

export async function loadMyOrdersFromCloud(): Promise<OrderRecord[]> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return [];
  const uid = auth.currentUser.uid;
  try {
    const q = query(collection(db, 'orders'), where('ownerUid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => docToOrderRecord(d.id, d.data()))
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  } catch (err) {
    console.warn('Cloud order fetch skipped:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

export async function loadAllOrdersFromCloudForAdmin(): Promise<OrderRecord[]> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return [];
  if ((auth.currentUser.email || '').toLowerCase() !== 'nesorx.ai@gmail.com') return [];
  try {
    const q = query(collection(db, 'orders'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => docToOrderRecord(d.id, d.data()))
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  } catch (err) {
    console.warn('Admin cloud order fetch skipped:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

export async function updateOrderStatusInCloud(order: OrderRecord): Promise<void> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return;
  if ((auth.currentUser.email || '').toLowerCase() !== 'nesorx.ai@gmail.com') return;
  const orderId = sanitizeCardId(order.id);
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: order.status,
      paymentStatus: order.paymentStatus,
      history: (order.history || []).slice(0, 50),
      updatedAtIso: (order.updatedAt || new Date().toISOString()).slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Order status cloud update skipped:', err instanceof Error ? err.message : String(err));
  }
}

export async function loadMySupportTicketsFromCloud(): Promise<SupportTicket[]> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return [];
  const uid = auth.currentUser.uid;
  try {
    const q = query(collection(db, 'support_tickets'), where('ownerUid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => docToSupportTicket(d.id, d.data()))
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  } catch (err) {
    console.warn('Cloud ticket fetch skipped:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

export async function loadAllSupportTicketsFromCloudForAdmin(): Promise<SupportTicket[]> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return [];
  if ((auth.currentUser.email || '').toLowerCase() !== 'nesorx.ai@gmail.com') return [];
  try {
    const q = query(collection(db, 'support_tickets'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => docToSupportTicket(d.id, d.data()))
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  } catch (err) {
    console.warn('Admin cloud ticket fetch skipped:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

export async function updateSupportTicketInCloud(ticket: SupportTicket): Promise<void> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return;
  const ticketId = sanitizeCardId(ticket.id);
  try {
    await updateDoc(doc(db, 'support_tickets', ticketId), {
      status: ticket.status,
      replies: (ticket.replies || []).slice(0, 100),
      updatedAtIso: (ticket.updatedAt || new Date().toISOString()).slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Support ticket cloud update skipped:', err instanceof Error ? err.message : String(err));
  }
}

const completedAutoSyncUsers = new Set<string>();

/**
 * Automatically runs after sign-in/session restore so that ANY cards, messages,
 * orders, support tickets, or upgrade requests created under this exact account
 * are restored from Cloud Firestore back into the server automatically after updates.
 */
export async function runFullAutoRestoreForUser(user: UserAccount, force = false): Promise<void> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return;
  const sessionKey = `${user.id}:${auth.currentUser.uid}`;
  if (!force && completedAutoSyncUsers.has(sessionKey)) return;
  completedAutoSyncUsers.add(sessionKey);

  const isAdmin =
    user.role === 'super_admin' ||
    user.role === 'admin' ||
    (auth.currentUser.email || '').toLowerCase() === 'nesorx.ai@gmail.com';

  try {
    const [serverCardsRes, serverOrdersRes, serverTicketsRes, serverMsgsRes] = await Promise.all([
      api.getMyCards().catch(() => ({ cards: [] as DigitalCard[] })),
      api.getMyOrders().catch(() => ({ orders: [] as OrderRecord[] })),
      api.getSupportTickets().catch(() => ({ tickets: [] as SupportTicket[] })),
      api.getMyMessages().catch(() => ({ messages: [] as CardMessage[] })),
    ]);

    const [cloudCards, cloudOrders, cloudTickets, cloudSubGrant] = await Promise.all([
      loadMyCardsFromCloud().catch(() => [] as DigitalCard[]),
      loadMyOrdersFromCloud().catch(() => [] as OrderRecord[]),
      loadMySupportTicketsFromCloud().catch(() => [] as SupportTicket[]),
      loadMySubscriptionGrantFromCloud().catch(() => null),
    ]);

    if (cloudSubGrant) {
      await api.syncSubscription(cloudSubGrant).catch(() => {});
    }

    const allCardsForMsgs = mergeCardsByNewest(serverCardsRes.cards, cloudCards);
    const cloudMsgs =
      allCardsForMsgs.length > 0
        ? await loadMyMessagesFromCloud(allCardsForMsgs).catch(() => [] as CardMessage[])
        : [];

    // Restore cloud-only, newer cloud, or image-richer cloud items into server under exact same account
    const serverCardMap = new Map(serverCardsRes.cards.map((c) => [c.id, c]));
    const cardsToRestore = cloudCards.filter((cc) => {
      const sc = serverCardMap.get(cc.id);
      if (!sc) return true;
      return (
        (Date.parse(cc.updatedAt) || 0) > (Date.parse(sc.updatedAt) || 0) ||
        cardHasMissingAssetsInCloud(cc, sc)
      );
    });

    const serverOrderMap = new Map(serverOrdersRes.orders.map((o) => [o.id, o]));
    const ordersToRestore = cloudOrders.filter((co) => {
      const so = serverOrderMap.get(co.id);
      if (!so) return true;
      return (Date.parse(co.updatedAt) || 0) > (Date.parse(so.updatedAt) || 0);
    });

    const serverTicketMap = new Map(serverTicketsRes.tickets.map((t) => [t.id, t]));
    const ticketsToRestore = cloudTickets.filter((ct) => {
      const st = serverTicketMap.get(ct.id);
      if (!st) return true;
      return (Date.parse(ct.updatedAt) || 0) > (Date.parse(st.updatedAt) || 0);
    });

    const serverMsgIds = new Set(serverMsgsRes.messages.map((m) => m.id));
    const msgsToRestore = cloudMsgs.filter((cm) => !serverMsgIds.has(cm.id));

    let adminRestorePayload: {
      cards?: DigitalCard[];
      orders?: OrderRecord[];
      supportTickets?: SupportTicket[];
      upgradeRequests?: UpgradeRequest[];
      users?: CloudUserProfileRecord[];
      subscriptionGrants?: SubscriptionGrant[];
    } = {};

    if (isAdmin) {
      const [allCloudCards, allCloudOrders, allCloudTickets, allCloudUpgrades, allCloudUsers, allCloudGrants] =
        await Promise.all([
          loadAllCardsFromCloudForAdmin().catch(() => [] as DigitalCard[]),
          loadAllOrdersFromCloudForAdmin().catch(() => [] as OrderRecord[]),
          loadAllSupportTicketsFromCloudForAdmin().catch(() => [] as SupportTicket[]),
          loadAllUpgradeRequestsFromCloudForAdmin().catch(() => [] as UpgradeRequest[]),
          loadAllUsersFromCloudForAdmin().catch(() => [] as CloudUserProfileRecord[]),
          loadAllSubscriptionGrantsFromCloudForAdmin().catch(() => [] as SubscriptionGrant[]),
        ]);
      adminRestorePayload = {
        cards: allCloudCards,
        orders: allCloudOrders,
        supportTickets: allCloudTickets,
        upgradeRequests: allCloudUpgrades,
        users: allCloudUsers,
        subscriptionGrants: allCloudGrants,
      };
    }

    const mergedRestoreCards = mergeCardsByNewest(cardsToRestore, adminRestorePayload.cards || []);
    const mergedRestoreOrders = mergeRecordsByNewest(ordersToRestore, adminRestorePayload.orders || []);
    const mergedRestoreTickets = mergeRecordsByNewest(ticketsToRestore, adminRestorePayload.supportTickets || []);

    if (
      mergedRestoreCards.length > 0 ||
      msgsToRestore.length > 0 ||
      mergedRestoreOrders.length > 0 ||
      mergedRestoreTickets.length > 0 ||
      (adminRestorePayload.upgradeRequests?.length || 0) > 0 ||
      (adminRestorePayload.users?.length || 0) > 0 ||
      (adminRestorePayload.subscriptionGrants?.length || 0) > 0
    ) {
      await api
        .syncRestore({
          cards: mergedRestoreCards,
          cardMessages: msgsToRestore,
          orders: mergedRestoreOrders,
          supportTickets: mergedRestoreTickets,
          upgradeRequests: adminRestorePayload.upgradeRequests,
          users: adminRestorePayload.users,
          subscriptionGrants: adminRestorePayload.subscriptionGrants,
        })
        .catch(() => {});
    }

    // Backup any server-only or newer server cards/orders/tickets back to Cloud Firestore
    const cloudCardMap = new Map(cloudCards.map((c) => [c.id, c]));
    const cardsToBackup = serverCardsRes.cards.filter((sc) => {
      const cc = cloudCardMap.get(sc.id);
      if (!cc) return true;
      return (
        (Date.parse(sc.updatedAt) || 0) > (Date.parse(cc.updatedAt) || 0) ||
        cardHasMissingAssetsInCloud(sc, cc)
      );
    });
    if (cardsToBackup.length > 0) {
      await Promise.allSettled(cardsToBackup.map((c) => saveCardToCloud(c)));
    }

    const cloudOrderIds = new Set(cloudOrders.map((o) => o.id));
    const ordersToBackup = serverOrdersRes.orders.filter((so) => !cloudOrderIds.has(so.id));
    if (ordersToBackup.length > 0) {
      await Promise.allSettled(ordersToBackup.map((o) => saveOrderToCloud(o)));
    }

    const cloudTicketIds = new Set(cloudTickets.map((t) => t.id));
    const ticketsToBackup = serverTicketsRes.tickets.filter((st) => !cloudTicketIds.has(st.id));
    if (ticketsToBackup.length > 0) {
      await Promise.allSettled(ticketsToBackup.map((t) => saveSupportTicketToCloud(t)));
    }
  } catch (err) {
    completedAutoSyncUsers.delete(sessionKey);
    console.warn('Auto backup restore skipped:', err instanceof Error ? err.message : String(err));
  }
}

export function clearAutoRestoreSession(): void {
  completedAutoSyncUsers.clear();
}


