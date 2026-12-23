import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSlug,
  validateSlug,
  validateSafeUrl,
  isValidUpiId,
  buildUpiPaymentHref,
  validatePaymentUrl,
  formatSafePaymentUrl,
  generateVCardString,
  computeCardQualityScore,
  sanitizeCardImportJson,
  calculatePlanPrice,
  formatInrFromMinor,
} from './cardLogic';
import type { DigitalCard } from '../types';

test('slug normalization and reserved route protection', () => {
  assert.equal(normalizeSlug('  NesorX AI! '), 'nesorx-ai');
  assert.equal(validateSlug('nesorx-ai').valid, true);
  assert.equal(validateSlug('admin').valid, false);
  assert.equal(validateSlug('dashboard').valid, false);
  assert.equal(validateSlug('ab').valid, false);
  assert.equal(validateSlug('Bad_Slug').valid, false);
});

test('safe URL validator rejects javascript and data schemes', () => {
  assert.equal(validateSafeUrl('https://instagram.com/nesorx-offisal'), true);
  assert.equal(validateSafeUrl('nesorx.ai'), true);
  assert.equal(validateSafeUrl('javascript:alert(1)'), false);
  assert.equal(validateSafeUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('UPI ID and Paytm/payment URL helpers validate safely', () => {
  assert.equal(isValidUpiId('nesorx@paytm'), true);
  assert.equal(isValidUpiId('shop.delhi-1@okaxis'), true);
  assert.equal(isValidUpiId('not-a-upi'), false);
  assert.equal(isValidUpiId('javascript:alert(1)@ok'), false);

  assert.equal(
    buildUpiPaymentHref('nesorx@paytm', 'NesorX AI'),
    'upi://pay?pa=nesorx%40paytm&cu=INR&pn=NesorX+AI',
  );
  assert.equal(buildUpiPaymentHref('bad-upi', 'Test'), '');

  assert.equal(validatePaymentUrl('https://paytm.me/AbCd123'), true);
  assert.equal(validatePaymentUrl('paytm.me/AbCd123'), true);
  assert.equal(validatePaymentUrl('upi://pay?pa=shop@paytm&pn=Shop&cu=INR'), true);
  assert.equal(validatePaymentUrl('upi://pay?pa=invalid'), false);
  assert.equal(validatePaymentUrl('javascript:alert(1)'), false);
  assert.equal(validatePaymentUrl('data:text/html,<svg onload=alert(1)>'), false);

  assert.equal(formatSafePaymentUrl('paytm.me/demo', 'shop@paytm', 'Shop'), 'https://paytm.me/demo');
  assert.equal(
    formatSafePaymentUrl('', 'shop@paytm', 'Shop'),
    'upi://pay?pa=shop%40paytm&cu=INR&pn=Shop',
  );
  assert.equal(formatSafePaymentUrl('javascript:alert(1)', 'bad'), '');
});

test('vCard generator produces valid RFC-escaped VCF output', () => {
  const vcf = generateVCardString({
    slug: 'nesorx-ai',
    profile: {
      fullName: 'Bhaskar Rajput',
      jobTitle: 'Founder; AI Architect',
      bio: 'Building NesorX, Connect Card\nNew Delhi',
    },
    business: {
      businessName: 'NesorX AI',
      category: 'startup',
      address: 'D-245 Karampura, New Delhi, India',
    },
    contact: {
      phone: '+917303587948',
      whatsapp: '+917303587948',
      email: 'nesorx@zohomail.in',
      website: 'https://nesorx.ai',
    },
  });

  assert.match(vcf, /^BEGIN:VCARD\r\nVERSION:3\.0/);
  assert.match(vcf, /FN:Bhaskar Rajput/);
  assert.match(vcf, /ORG:NesorX AI/);
  assert.match(vcf, /TITLE:Founder\\; AI Architect/);
  assert.match(vcf, /ADR;TYPE=WORK:;;D-245 Karampura\\, New Delhi\\, India;;;;/);
  assert.match(vcf, /END:VCARD$/);
});

test('JSON import sanitizer rejects XSS payloads and accepts valid card JSON', () => {
  const malicious = JSON.stringify({
    title: 'Test',
    profile: { fullName: '<script>alert(1)</script>' },
    business: { businessName: 'Acme', category: 'startup', address: 'Delhi' },
    contact: { phone: '7303587948', whatsapp: '7303587948', email: 'a@b.com' },
    socialLinks: [],
  });
  assert.equal(sanitizeCardImportJson(malicious).ok, false);

  const valid = JSON.stringify({
    title: 'Bhaskar Card',
    profile: { fullName: 'Bhaskar Rajput', jobTitle: 'Founder', bio: 'AI Systems' },
    business: { businessName: 'NesorX AI', category: 'startup', address: 'New Delhi' },
    contact: { phone: '7303587948', whatsapp: '7303587948', email: 'nesorx@zohomail.in' },
    socialLinks: [
      { id: '1', platform: 'instagram', label: 'Instagram', url: 'https://instagram.com/nesorx-offisal', visible: true },
    ],
  });
  const parsed = sanitizeCardImportJson(valid);
  assert.equal(parsed.ok, true);
});

test('card quality score and subscription pricing calculations', () => {
  const sampleCard: DigitalCard = {
    id: '1',
    ownerId: 'u1',
    slug: 'nesorx-ai',
    title: 'NesorX AI',
    status: 'published',
    isPublic: true,
    templateId: 'orange-tech',
    language: 'bilingual',
    profile: {
      fullName: 'Bhaskar Rajput / Bhopendra Rajput',
      jobTitle: 'Founders',
      bio: 'Building intelligent digital business cards and NFC identity products.',
    },
    business: {
      businessName: 'NesorX AI',
      category: 'startup',
      address: 'D-245 Karampura, New Delhi, India',
    },
    contact: {
      phone: '7303587948',
      whatsapp: '7303587948',
      email: 'nesorx@zohomail.in',
    },
    socialLinks: [
      { id: 'ig', platform: 'instagram', label: 'Instagram', url: 'https://instagram.com/nesorx-offisal', visible: true },
    ],
    sections: [],
    theme: {
      backgroundColor: '#0C0C0D',
      surfaceColor: '#151518',
      textColor: '#FFFFFF',
      accentColor: '#FF4D00',
      borderRadius: 'lg',
      buttonStyle: 'solid',
      fontScale: 'standard',
    },
    version: 1,
    versions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  assert.equal(computeCardQualityScore(sampleCard).score, 100);
  assert.equal(calculatePlanPrice('free', 'monthly'), 0);
  assert.equal(calculatePlanPrice('pro', 'monthly'), 999);
  assert.equal(calculatePlanPrice('business', 'monthly'), 1999);
  assert.equal(calculatePlanPrice('premium', 'monthly'), 2999);
  assert.equal(formatInrFromMinor(99900), '₹999');
});
