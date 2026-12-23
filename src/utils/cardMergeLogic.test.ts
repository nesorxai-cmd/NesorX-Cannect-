import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cardHasMissingAssetsInCloud,
  hasUsableImageUrl,
  mergeCardSafely,
  mergePersonalInfoSafely,
  mergeServicesSafely,
  normalizeImageDataUrlPrefix,
  reconcileGallerySafely,
} from './cardMergeLogic';
import type { DigitalCard } from '../types';

function makeBaseCard(overrides: Partial<DigitalCard> = {}): DigitalCard {
  return {
    id: 'card_1',
    ownerId: 'usr_1',
    ownerEmail: 'owner@example.com',
    slug: 'demo-card',
    title: 'Demo Card',
    status: 'published',
    isPublic: true,
    templateId: 'orange-tech',
    language: 'en',
    profile: {
      fullName: 'Owner',
      jobTitle: 'Founder',
      bio: 'Hello world',
    },
    business: {
      businessName: 'Demo Biz',
      category: 'startup',
      address: 'Delhi',
    },
    contact: { phone: '9999999999', whatsapp: '9999999999', email: 'owner@example.com' },
    socialLinks: [],
    sections: [],
    theme: {
      backgroundColor: '#090B12',
      surfaceColor: '#111524',
      textColor: '#FFFFFF',
      accentColor: '#4F46E5',
      borderRadius: 'lg',
      buttonStyle: 'solid',
      fontScale: 'standard',
    },
    version: 1,
    versions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('normalizeImageDataUrlPrefix lowercases MIME prefix and maps jpg to jpeg', () => {
  assert.equal(
    normalizeImageDataUrlPrefix('DATA:IMAGE/JPG;base64,AAAA'),
    'data:image/jpeg;base64,AAAA',
  );
  assert.equal(
    normalizeImageDataUrlPrefix('data:Image/PNG;base64,BBBB'),
    'data:image/png;base64,BBBB',
  );
  assert.equal(normalizeImageDataUrlPrefix('/assets/images/hero.jpg'), '/assets/images/hero.jpg');
});

test('hasUsableImageUrl accepts inline images, https URLs, and safe /assets/ paths', () => {
  assert.equal(hasUsableImageUrl('data:image/webp;base64,ABC123'), true);
  assert.equal(hasUsableImageUrl('https://cdn.example.com/a.jpg'), true);
  assert.equal(hasUsableImageUrl('/assets/images/product.jpg'), true);
  assert.equal(hasUsableImageUrl('/assets/../etc/passwd'), false);
  assert.equal(hasUsableImageUrl('javascript:alert(1)'), false);
  assert.equal(hasUsableImageUrl(''), false);
});

test('mergeCardSafely never wipes existing images when incoming cloud copy is unhydrated', () => {
  const existing = makeBaseCard({
    profile: {
      fullName: 'Owner',
      jobTitle: 'Founder',
      bio: 'Old bio',
      profileImage: 'data:image/jpeg;base64,PROFILE_DATA',
      coverImage: 'data:image/webp;base64,COVER_DATA',
    },
    business: {
      businessName: 'Demo Biz',
      category: 'startup',
      address: 'Delhi',
      businessLogo: 'data:image/png;base64,LOGO_DATA',
    },
    services: [{ id: 's1', title: 'Consulting', description: 'Desc', visible: true, imageUrl: 'data:image/jpeg;base64,SVC_DATA' }],
    gallery: [{ id: 'g1', imageUrl: 'data:image/jpeg;base64,GAL_DATA', caption: 'Office', visible: true, createdAt: '2026-01-01T00:00:00.000Z' }],
    cardType: 'personal',
    linkedCardId: 'card_biz',
  });

  const incomingUnhydrated = makeBaseCard({
    updatedAt: '2026-02-01T00:00:00.000Z',
    profile: {
      fullName: 'Owner',
      jobTitle: 'Founder',
      bio: 'New bio',
    },
    business: {
      businessName: 'Demo Biz Updated',
      category: 'startup',
      address: 'Delhi',
    },
    services: [{ id: 's1', title: 'Consulting Pro', description: 'Updated', visible: true, imageUrl: '' }],
    gallery: [],
  });

  const merged = mergeCardSafely(existing, incomingUnhydrated);
  assert.equal(merged.profile.bio, 'New bio');
  assert.equal(merged.profile.profileImage, 'data:image/jpeg;base64,PROFILE_DATA');
  assert.equal(merged.profile.coverImage, 'data:image/webp;base64,COVER_DATA');
  assert.equal(merged.business.businessLogo, 'data:image/png;base64,LOGO_DATA');
  assert.equal(merged.services?.[0]?.title, 'Consulting Pro');
  assert.equal(merged.services?.[0]?.imageUrl, 'data:image/jpeg;base64,SVC_DATA');
  assert.equal(merged.gallery?.length, 1);
  assert.equal(merged.gallery?.[0]?.imageUrl, 'data:image/jpeg;base64,GAL_DATA');
  assert.equal(merged.cardType, 'personal');
  assert.equal(merged.linkedCardId, 'card_biz');
});

test('mergePersonalInfoSafely preserves hidden fields and document photos', () => {
  const existing = {
    aadhaarNumber: '123456789012',
    drivingLicenseNumber: 'DL0120201234',
    hideAllSensitive: true,
    visibility: { aadhaarNumber: 'hidden' as const },
    documents: [{ id: 'doc1', label: 'DL', imageUrl: 'data:image/jpeg;base64,DL_IMG', visibility: 'pin_locked' as const }],
  };
  const incoming = {
    bloodGroup: 'O+',
    hideAllSensitive: true,
    visibility: { bloodGroup: 'public' as const },
    documents: [],
  };
  const merged = mergePersonalInfoSafely(existing, incoming)!;
  assert.equal(merged.aadhaarNumber, '123456789012');
  assert.equal(merged.drivingLicenseNumber, 'DL0120201234');
  assert.equal(merged.bloodGroup, 'O+');
  assert.equal(merged.documents?.length, 1);
  assert.equal(merged.documents?.[0]?.imageUrl, 'data:image/jpeg;base64,DL_IMG');
});

test('cardHasMissingAssetsInCloud detects unbacked images and document photos', () => {
  const local = makeBaseCard({
    profile: { fullName: 'A', jobTitle: 'B', bio: 'C', profileImage: 'data:image/jpeg;base64,IMG' },
  });
  const cloud = makeBaseCard({
    profile: { fullName: 'A', jobTitle: 'B', bio: 'C' },
  });
  assert.equal(cardHasMissingAssetsInCloud(local, cloud), true);
  assert.equal(cardHasMissingAssetsInCloud(local, local), false);
});

test('reconcileGallerySafely and mergeServicesSafely retain populated entries across partial sync', () => {
  const gal = reconcileGallerySafely(
    [{ id: 'g1', imageUrl: 'data:image/jpeg;base64,ONE', visible: true, createdAt: '2026-01-01T00:00:00.000Z' }],
    [{ id: 'g2', imageUrl: 'data:image/jpeg;base64,TWO', visible: true, createdAt: '2026-01-02T00:00:00.000Z' }],
  );
  assert.equal(gal.length, 2);

  const svcs = mergeServicesSafely(
    [{ id: 's1', title: 'Old', description: '', visible: true, imageUrl: 'data:image/jpeg;base64,S1' }],
    [{ id: 's1', title: 'New', description: '', visible: true }],
  );
  assert.equal(svcs[0]?.imageUrl, 'data:image/jpeg;base64,S1');
});
