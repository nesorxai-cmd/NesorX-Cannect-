import type { CardGalleryItem, CardServiceItem, DigitalCard, PersonalCardInfo } from '../types';

/**
 * Normalizes inline image data URL MIME prefixes to lowercase so strict
 * Firestore rules and regex validators never reject uppercase prefixes.
 */
export function normalizeImageDataUrlPrefix(val?: string | null): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/^data:image\/([a-z0-9.+-]+);base64,/i);
  if (!match) return trimmed;
  let subtype = match[1].toLowerCase();
  if (subtype === 'jpg') subtype = 'jpeg';
  return `data:image/${subtype};base64,${trimmed.slice(match[0].length)}`;
}

/**
 * Returns true if a card image string looks like a non-empty persisted URL
 * (inline base64 image, https/http URL, or safe local /assets/ image path).
 */
export function hasUsableImageUrl(val?: string | null): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^data:image\/(jpeg|jpg|png|webp|avif);base64,/i.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..')) return true;
  return false;
}

/**
 * Merges service lists without wiping existing service images when an incoming
 * sync/cloud snapshot carries empty imageUrl slots for the same service ID.
 */
export function mergeServicesSafely(
  existing: CardServiceItem[] | undefined,
  incoming: CardServiceItem[] | undefined,
): CardServiceItem[] {
  const existingList = Array.isArray(existing) ? existing : [];
  if (!Array.isArray(incoming)) return existingList;
  if (incoming.length === 0 && existingList.length > 0) {
    return existingList;
  }
  const existingById = new Map(existingList.map((s) => [s.id, s]));
  return incoming.map((svc) => {
    const prev = existingById.get(svc.id);
    const incomingUrl = hasUsableImageUrl(svc.imageUrl)
      ? normalizeImageDataUrlPrefix(svc.imageUrl)
      : '';
    const prevUrl = prev && hasUsableImageUrl(prev.imageUrl)
      ? normalizeImageDataUrlPrefix(prev.imageUrl)
      : '';
    const finalUrl = incomingUrl || prevUrl || undefined;
    return finalUrl ? { ...svc, imageUrl: finalUrl } : { ...svc, imageUrl: undefined };
  });
}

/**
 * Merges gallery photo lists without losing images when an incoming cloud or
 * server copy is temporarily missing an asset (e.g., partial hydration or
 * transient read error).
 */
export function mergeGallerySafely(
  existing: CardGalleryItem[] | undefined,
  incoming: CardGalleryItem[] | undefined,
): CardGalleryItem[] {
  const existingList = Array.isArray(existing) ? existing : [];
  const incomingList = Array.isArray(incoming) ? incoming : [];

  if (incomingList.length === 0) {
    return existingList.filter((item) => hasUsableImageUrl(item.imageUrl));
  }

  const existingById = new Map(existingList.map((g) => [g.id, g]));
  const seenIds = new Set<string>();
  const merged: CardGalleryItem[] = [];

  for (const item of incomingList) {
    seenIds.add(item.id);
    const prev = existingById.get(item.id);
    const incomingUrl = hasUsableImageUrl(item.imageUrl)
      ? normalizeImageDataUrlPrefix(item.imageUrl)
      : '';
    const prevUrl = prev && hasUsableImageUrl(prev.imageUrl)
      ? normalizeImageDataUrlPrefix(prev.imageUrl)
      : '';
    const finalUrl = incomingUrl || prevUrl;
    if (!finalUrl) continue;
    merged.push({
      ...prev,
      ...item,
      imageUrl: finalUrl,
    });
  }

  // Keep existing items that have valid images only if incoming had fewer entries
  // AND any missing item was not explicitly deleted? Wait: during cloud/server
  // reconciliation we pass preferPreservingExisting=true, whereas explicit user
  // saves in PUT /cards/:id replace gallery directly.
  return merged;
}

/**
 * Merges gallery during cloud/server reconciliation (keeps valid photos from
 * either side so partial asset hydration never silently deletes a user's photo).
 */
export function reconcileGallerySafely(
  existing: CardGalleryItem[] | undefined,
  incoming: CardGalleryItem[] | undefined,
): CardGalleryItem[] {
  const base = mergeGallerySafely(existing, incoming);
  const existingList = Array.isArray(existing) ? existing : [];
  const seen = new Set(base.map((g) => g.id));
  const out = [...base];
  for (const item of existingList) {
    if (!seen.has(item.id) && hasUsableImageUrl(item.imageUrl)) {
      out.push({
        ...item,
        imageUrl: normalizeImageDataUrlPrefix(item.imageUrl),
      });
    }
  }
  return out.slice(0, 24);
}

/**
 * Merges Personal Card info safely so hidden/masked/pin_locked fields and
 * document photos survive syncs even if one copy was projected for public use.
 */
export function mergePersonalInfoSafely(
  existing: PersonalCardInfo | undefined,
  incoming: PersonalCardInfo | undefined,
): PersonalCardInfo | undefined {
  if (!existing && !incoming) return undefined;
  if (!incoming) return existing;
  if (!existing) return incoming;

  const mergedDocsMap = new Map<string, NonNullable<PersonalCardInfo['documents']>[number]>();
  for (const d of existing.documents || []) {
    if (d && d.id && hasUsableImageUrl(d.imageUrl)) {
      mergedDocsMap.set(d.id, { ...d, imageUrl: normalizeImageDataUrlPrefix(d.imageUrl) });
    }
  }
  for (const d of incoming.documents || []) {
    if (d && d.id && hasUsableImageUrl(d.imageUrl)) {
      mergedDocsMap.set(d.id, { ...d, imageUrl: normalizeImageDataUrlPrefix(d.imageUrl) });
    }
  }

  const out: PersonalCardInfo = {
    ...existing,
    ...incoming,
    hideAllSensitive:
      incoming.hideAllSensitive !== undefined
        ? incoming.hideAllSensitive
        : existing.hideAllSensitive,
    visibility: {
      ...(existing.visibility || {}),
      ...(incoming.visibility || {}),
    },
    emergencyContacts:
      Array.isArray(incoming.emergencyContacts) && incoming.emergencyContacts.length > 0
        ? incoming.emergencyContacts
        : existing.emergencyContacts,
    emergencyPinHash: incoming.emergencyPinHash || existing.emergencyPinHash,
    hasEmergencyPin: Boolean(
      incoming.hasEmergencyPin ||
        existing.hasEmergencyPin ||
        incoming.emergencyPinHash ||
        existing.emergencyPinHash,
    ),
  };

  const mergedDocs = Array.from(mergedDocsMap.values()).slice(0, 8);
  if (mergedDocs.length > 0) {
    out.documents = mergedDocs;
  }

  return out;
}

/**
 * Safely merges a newer incoming card into an existing card without ever
 * destroying populated images, Personal Card fields, or card metadata when
 * the incoming copy was only partially hydrated.
 */
export function mergeCardSafely(existing: DigitalCard, incoming: DigitalCard): DigitalCard {
  const existingProfileImg = hasUsableImageUrl(existing.profile?.profileImage)
    ? normalizeImageDataUrlPrefix(existing.profile.profileImage)
    : undefined;
  const incomingProfileImg = hasUsableImageUrl(incoming.profile?.profileImage)
    ? normalizeImageDataUrlPrefix(incoming.profile.profileImage)
    : undefined;

  const existingCoverImg = hasUsableImageUrl(existing.profile?.coverImage)
    ? normalizeImageDataUrlPrefix(existing.profile.coverImage)
    : undefined;
  const incomingCoverImg = hasUsableImageUrl(incoming.profile?.coverImage)
    ? normalizeImageDataUrlPrefix(incoming.profile.coverImage)
    : undefined;

  const existingLogoImg = hasUsableImageUrl(existing.business?.businessLogo)
    ? normalizeImageDataUrlPrefix(existing.business.businessLogo)
    : undefined;
  const incomingLogoImg = hasUsableImageUrl(incoming.business?.businessLogo)
    ? normalizeImageDataUrlPrefix(incoming.business.businessLogo)
    : undefined;

  const nextCardType =
    incoming.cardType === 'personal' || existing.cardType === 'personal'
      ? incoming.cardType || existing.cardType
      : 'business';

  return {
    ...existing,
    ...incoming,
    ownerEmail: incoming.ownerEmail || existing.ownerEmail,
    cardType: nextCardType,
    linkedCardId: incoming.linkedCardId || existing.linkedCardId,
    department: incoming.department ?? existing.department,
    nfcLanding: incoming.nfcLanding || existing.nfcLanding,
    analytics: existing.analytics || incoming.analytics,
    versions:
      Array.isArray(incoming.versions) && incoming.versions.length > 0
        ? incoming.versions
        : existing.versions || [],
    profile: {
      ...existing.profile,
      ...incoming.profile,
      ...(incomingProfileImg || existingProfileImg
        ? { profileImage: incomingProfileImg || existingProfileImg }
        : {}),
      ...(incomingCoverImg || existingCoverImg
        ? { coverImage: incomingCoverImg || existingCoverImg }
        : {}),
    },
    business: {
      ...existing.business,
      ...incoming.business,
      ...(incomingLogoImg || existingLogoImg
        ? { businessLogo: incomingLogoImg || existingLogoImg }
        : {}),
    },
    services: mergeServicesSafely(existing.services, incoming.services),
    gallery: reconcileGallerySafely(existing.gallery, incoming.gallery),
    personalInfo: mergePersonalInfoSafely(existing.personalInfo, incoming.personalInfo),
  };
}

/**
 * Returns true if the server/local card holds inline image assets (or personal
 * card document photos) that appear missing from the cloud card copy and should
 * be re-uploaded to Firestore immediately even if updatedAt timestamps match.
 */
export function cardHasMissingAssetsInCloud(
  source: DigitalCard,
  cloud: DigitalCard,
): boolean {
  if (hasUsableImageUrl(source.profile?.profileImage) && !hasUsableImageUrl(cloud.profile?.profileImage)) {
    return true;
  }
  if (hasUsableImageUrl(source.profile?.coverImage) && !hasUsableImageUrl(cloud.profile?.coverImage)) {
    return true;
  }
  if (hasUsableImageUrl(source.business?.businessLogo) && !hasUsableImageUrl(cloud.business?.businessLogo)) {
    return true;
  }
  const cloudGalleryIds = new Set(
    (cloud.gallery || []).filter((g) => hasUsableImageUrl(g.imageUrl)).map((g) => g.id),
  );
  if ((source.gallery || []).some((g) => hasUsableImageUrl(g.imageUrl) && !cloudGalleryIds.has(g.id))) {
    return true;
  }
  const cloudServiceImgIds = new Set(
    (cloud.services || []).filter((s) => hasUsableImageUrl(s.imageUrl)).map((s) => s.id),
  );
  if ((source.services || []).some((s) => hasUsableImageUrl(s.imageUrl) && !cloudServiceImgIds.has(s.id))) {
    return true;
  }
  const cloudDocIds = new Set(
    (cloud.personalInfo?.documents || []).filter((d) => hasUsableImageUrl(d.imageUrl)).map((d) => d.id),
  );
  if (
    (source.personalInfo?.documents || []).some(
      (d) => hasUsableImageUrl(d.imageUrl) && !cloudDocIds.has(d.id),
    )
  ) {
    return true;
  }
  return false;
}
