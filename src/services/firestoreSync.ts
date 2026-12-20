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
  CardMessage,
  DigitalCard,
  OrderRecord,
  SupportTicket,
  UserAccount,
} from '../types';

const MAX_CLOUD_ASSET_DATA_URL_LENGTH = 840_000; // safely below 920k rule & 1MB doc limit
const VALID_ASSET_SLOTS = ['profile', 'cover', 'logo'] as const;
type AssetSlot = (typeof VALID_ASSET_SLOTS)[number];

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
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

function sanitizeSlug(rawSlug: string): string {
  const cleaned = rawSlug
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return cleaned.length >= 3 ? cleaned : `card-${Date.now().toString(36)}`;
}

async function shrinkDataUrlForCloud(dataUrl: string, maxLength = MAX_CLOUD_ASSET_DATA_URL_LENGTH): Promise<string> {
  if (!dataUrl.startsWith('data:image/')) return dataUrl;
  if (
    dataUrl.length <= maxLength &&
    (dataUrl.startsWith('data:image/jpeg;base64,') ||
      dataUrl.startsWith('data:image/jpg;base64,') ||
      dataUrl.startsWith('data:image/png;base64,') ||
      dataUrl.startsWith('data:image/webp;base64,') ||
      dataUrl.startsWith('data:image/avif;base64,'))
  ) {
    return dataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl.slice(0, maxLength);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const qualities = [0.82, 0.72, 0.6, 0.48, 0.36];
      const maxDims = [1600, 1280, 1024, 800, 640];
      for (let i = 0; i < maxDims.length; i += 1) {
        const maxDim = maxDims[i];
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
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#0C0C0D';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', qualities[i]);
        if (compressed.length <= maxLength) {
          resolve(compressed);
          return;
        }
      }
      const fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.width = 480;
      fallbackCanvas.height = Math.max(1, Math.round((img.height / Math.max(1, img.width)) * 480));
      const fctx = fallbackCanvas.getContext('2d');
      if (fctx) {
        fctx.drawImage(img, 0, 0, fallbackCanvas.width, fallbackCanvas.height);
        resolve(fallbackCanvas.toDataURL('image/jpeg', 0.5));
        return;
      }
      resolve(dataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function isInlineImageDataUrl(val?: string): val is string {
  return typeof val === 'string' && val.startsWith('data:image/');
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
    theme: (data.theme || {
      backgroundColor: '#0C0C0D',
      surfaceColor: '#151518',
      textColor: '#FFFFFF',
      accentColor: '#FF4D00',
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

async function hydrateCardAssets(cardId: string, card: DigitalCard, data: DocumentData): Promise<DigitalCard> {
  const slotsToLoad: AssetSlot[] = [];
  if (data.hasProfileAsset) slotsToLoad.push('profile');
  if (data.hasCoverAsset) slotsToLoad.push('cover');
  if (data.hasLogoAsset) slotsToLoad.push('logo');
  if (slotsToLoad.length === 0) return card;

  const next: DigitalCard = {
    ...card,
    profile: { ...card.profile },
    business: { ...card.business },
  };

  await Promise.all(
    slotsToLoad.map(async (slot) => {
      try {
        const snap = await getDoc(doc(db, 'cards', cardId, 'assets', slot));
        if (!snap.exists()) return;
        const dataUrl = snap.data()?.dataUrl;
        if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return;
        if (slot === 'profile') next.profile.profileImage = dataUrl;
        if (slot === 'cover') next.profile.coverImage = dataUrl;
        if (slot === 'logo') next.business.businessLogo = dataUrl;
      } catch {
        // Keep metadata card intact even if an individual asset fails to load
      }
    }),
  );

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

export async function saveCardToCloud(card: DigitalCard): Promise<void> {
  if (!isVerifiedFirebaseUser() || !auth.currentUser) return;
  const uid = auth.currentUser.uid;
  const email = auth.currentUser.email!;
  const cardId = sanitizeCardId(card.id);
  const cardRef = doc(db, 'cards', cardId);

  const profileImageRaw = card.profile.profileImage;
  const coverImageRaw = card.profile.coverImage;
  const businessLogoRaw = card.business.businessLogo;

  const hasProfileAsset = isInlineImageDataUrl(profileImageRaw);
  const hasCoverAsset = isInlineImageDataUrl(coverImageRaw);
  const hasLogoAsset = isInlineImageDataUrl(businessLogoRaw);

  const cleanProfile = { ...(card.profile || { fullName: 'Card Owner', jobTitle: '', bio: '' }) };
  if (hasProfileAsset) delete cleanProfile.profileImage;
  const cleanCover = hasCoverAsset ? undefined : coverImageRaw;
  if (hasCoverAsset) delete cleanProfile.coverImage;
  else if (cleanCover !== undefined) cleanProfile.coverImage = cleanCover;

  const cleanBusiness = { ...(card.business || { businessName: '', category: 'individual', address: '' }) };
  if (hasLogoAsset) delete cleanBusiness.businessLogo;

  const cleanContact = { ...(card.contact || { phone: '', whatsapp: '', email }) };
  const cleanTheme = card.theme
    ? { ...card.theme }
    : {
        backgroundColor: '#0C0C0D',
        surfaceColor: '#151518',
        textColor: '#FFFFFF',
        accentColor: '#FF4D00',
        borderRadius: 'lg' as const,
        buttonStyle: 'solid' as const,
        fontScale: 'standard' as const,
      };

  const nowIso = new Date().toISOString();
  const status = ['draft', 'published', 'unpublished', 'expired', 'archived'].includes(card.status)
    ? card.status
    : 'draft';
  const safeUpdatedIso = (card.updatedAt || nowIso).slice(0, 64);
  const safeCreatedIso = (card.createdAt || nowIso).slice(0, 64);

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
    theme: cleanTheme,
    hasProfileAsset,
    hasCoverAsset,
    hasLogoAsset,
    version: Math.max(1, Number(card.version) || 1),
    analytics: card.analytics ? stripUndefined(card.analytics) : undefined,
    updatedAtIso: safeUpdatedIso,
    updatedAt: serverTimestamp(),
  });

  try {
    let existsInCloud = false;
    let effectiveOwnerUid = uid;

    try {
      const snap = await getDoc(cardRef);
      existsInCloud = snap.exists();
      if (existsInCloud) {
        effectiveOwnerUid = String(snap.data()?.ownerUid || uid);
      }
    } catch {
      // Proceed cleanly as create if pre-check is blocked on missing doc
      existsInCloud = false;
    }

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
        return;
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

    // Asset uploads run best-effort AFTER core card record is safely persisted in Firestore
    const uploadAsset = async (slot: AssetSlot, rawUrl: string | undefined, shouldKeep: boolean) => {
      const assetRef = doc(db, 'cards', cardId, 'assets', slot);
      try {
        if (!shouldKeep || !rawUrl) {
          await deleteDoc(assetRef).catch(() => {});
          return;
        }
        const compact = await shrinkDataUrlForCloud(rawUrl);
        if (!compact.startsWith('data:image/') || compact.length > 920_000) return;
        await setDoc(assetRef, {
          slot,
          ownerUid: effectiveOwnerUid,
          dataUrl: compact,
          updatedAt: serverTimestamp(),
        });
      } catch (assetErr) {
        console.warn(`Cloud asset sync skipped (${slot}):`, assetErr instanceof Error ? assetErr.message : String(assetErr));
      }
    };

    await Promise.all([
      uploadAsset('profile', profileImageRaw, hasProfileAsset),
      uploadAsset('cover', coverImageRaw, hasCoverAsset),
      uploadAsset('logo', businessLogoRaw, hasLogoAsset),
    ]);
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
    await Promise.all(
      VALID_ASSET_SLOTS.map((slot) => deleteDoc(doc(db, 'cards', cardId, 'assets', slot)).catch(() => {})),
    );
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
        return hydrateCardAssets(d.id, card, data);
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
    const results = snap.docs.map((d) => docToDigitalCard(d.id, d.data()));
    return results.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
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
    return hydrateCardAssets(docSnap.id, card, data);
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
    if (cloudTime > serverTime) {
      byId.set(cloud.id, {
        ...existing,
        ...cloud,
        ownerEmail: cloud.ownerEmail || existing.ownerEmail,
        analytics: existing.analytics || cloud.analytics,
      });
    } else if (!existing.ownerEmail && cloud.ownerEmail) {
      byId.set(cloud.id, { ...existing, ownerEmail: cloud.ownerEmail });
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

    // 1. Hydrate cloud-only or newer cloud cards back into Express (so AI, QR, vCard, messaging stay live after updates!)
    const toHydrateOnServer = cloudCards.filter((cc) => {
      const sc = serverById.get(cc.id);
      if (!sc) return true;
      return (Date.parse(cc.updatedAt) || 0) > (Date.parse(sc.updatedAt) || 0);
    });
    if (toHydrateOnServer.length > 0) {
      await api.syncCards(toHydrateOnServer).catch(() => {});
    }

    // 2. Back up any server-only or newer server cards into Firestore
    const toBackupInCloud = serverCards.filter((sc) => {
      const cc = cloudById.get(sc.id);
      if (!cc) return true;
      return (Date.parse(sc.updatedAt) || 0) > (Date.parse(cc.updatedAt) || 0);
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
