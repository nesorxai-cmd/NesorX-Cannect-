import { z } from 'zod';
import type { BillingCycle, DigitalCard, PlanId } from '../types';
import { SUBSCRIPTION_PLANS } from '../constants/plans';

export const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'auth',
  'dashboard',
  'login',
  'signup',
  'forgot-password',
  'reset-password',
  'pricing',
  'services',
  'samples',
  'about',
  'contact',
  'faq',
  'privacy',
  'terms',
  'card',
  'cards',
  'settings',
  'support',
  'public',
  'static',
  'assets',
]);

export function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

export function validateSlug(slug: string): { valid: boolean; reason?: string } {
  const normalized = normalizeSlug(slug);
  if (normalized !== slug) {
    return { valid: false, reason: 'Slug may only contain lowercase letters, numbers, and hyphens.' };
  }
  if (normalized.length < 3 || normalized.length > 48) {
    return { valid: false, reason: 'Slug must be between 3 and 48 characters.' };
  }
  if (RESERVED_SLUGS.has(normalized)) {
    return { valid: false, reason: `"${normalized}" is a reserved platform route.` };
  }
  return { valid: true };
}

export function validateSafeUrl(url: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^(javascript|vbscript|data):/i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatSafeExternalUrl(url: string): string {
  if (!url) return '#';
  const trimmed = url.trim();
  if (/^(javascript|vbscript|data):/i.test(trimmed)) return '#';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function isValidUpiId(upiId: string): boolean {
  if (!upiId) return false;
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,31}$/.test(upiId.trim());
}

export function buildUpiPaymentHref(upiId: string, payeeName?: string): string {
  const cleaned = upiId.trim();
  if (!isValidUpiId(cleaned)) return '';
  const params = new URLSearchParams({
    pa: cleaned,
    cu: 'INR',
  });
  const safeName = (payeeName || '').trim().slice(0, 60);
  if (safeName) params.set('pn', safeName);
  return `upi://pay?${params.toString()}`;
}

export function validatePaymentUrl(url: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^(javascript|vbscript|data):/i.test(trimmed)) return false;
  if (/^upi:\/\/pay\?/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const pa = parsed.searchParams.get('pa') || '';
      return parsed.protocol === 'upi:' && isValidUpiId(pa);
    } catch {
      return false;
    }
  }
  return validateSafeUrl(trimmed);
}

export function formatSafePaymentUrl(url?: string, upiId?: string, payeeName?: string): string {
  const trimmed = (url || '').trim();
  if (trimmed && validatePaymentUrl(trimmed)) {
    if (/^upi:\/\/pay\?/i.test(trimmed)) return trimmed;
    return formatSafeExternalUrl(trimmed);
  }
  if (upiId && isValidUpiId(upiId)) {
    return buildUpiPaymentHref(upiId, payeeName);
  }
  return '';
}

export function escapeVCardValue(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function generateVCardString(card: Pick<DigitalCard, 'profile' | 'business' | 'contact' | 'slug'>): string {
  const fullName = (card.profile.fullName || 'NesorX Contact').trim();
  const parts = fullName.split(/\s+/);
  const firstName = parts[0] || '';
  const lastName = parts.slice(1).join(' ');

  const lines: string[] = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeVCardValue(fullName)}`,
    `N:${escapeVCardValue(lastName)};${escapeVCardValue(firstName)};;;`,
  ];

  if (card.business.businessName) {
    lines.push(`ORG:${escapeVCardValue(card.business.businessName)}`);
  }
  if (card.profile.jobTitle) {
    lines.push(`TITLE:${escapeVCardValue(card.profile.jobTitle)}`);
  }
  if (card.contact.phone) {
    lines.push(`TEL;TYPE=CELL,VOICE:${card.contact.phone.replace(/[^+\d]/g, '')}`);
  }
  if (card.contact.whatsapp && card.contact.whatsapp !== card.contact.phone) {
    lines.push(`TEL;TYPE=MSG:${card.contact.whatsapp.replace(/[^+\d]/g, '')}`);
  }
  if (card.contact.email) {
    lines.push(`EMAIL;TYPE=WORK,INTERNET:${card.contact.email.trim()}`);
  }
  if (card.contact.website && validateSafeUrl(card.contact.website)) {
    lines.push(`URL:${formatSafeExternalUrl(card.contact.website)}`);
  }
  if (card.business.address) {
    lines.push(`ADR;TYPE=WORK:;;${escapeVCardValue(card.business.address)};;;;`);
  }
  if (card.profile.bio) {
    lines.push(`NOTE:${escapeVCardValue(card.profile.bio)}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export interface QualityCheckResult {
  score: number;
  maxScore: number;
  checks: Array<{ id: string; label: string; passed: boolean; suggestion?: string }>;
}

export function computeCardQualityScore(card: DigitalCard): QualityCheckResult {
  const checks = [
    {
      id: 'name',
      label: 'Full name provided',
      passed: card.profile.fullName.trim().length >= 2,
      suggestion: 'Add a full name (2+ characters).',
    },
    {
      id: 'business',
      label: 'Business name & designation',
      passed: card.business.businessName.trim().length >= 2 && card.profile.jobTitle.trim().length >= 2,
      suggestion: 'Include your company name and role title.',
    },
    {
      id: 'contact',
      label: 'Primary contact channels',
      passed: Boolean(card.contact.phone.trim() && card.contact.email.trim()),
      suggestion: 'Provide both a phone/WhatsApp number and email address.',
    },
    {
      id: 'address',
      label: 'Location or address set',
      passed: card.business.address.trim().length >= 4,
      suggestion: 'Add your city or office location for local credibility.',
    },
    {
      id: 'social',
      label: 'At least one visible social link',
      passed: card.socialLinks.some((s) => s.visible && validateSafeUrl(s.url)),
      suggestion: 'Connect at least one valid social profile.',
    },
    {
      id: 'bio',
      label: 'Business description / bio',
      passed: card.profile.bio.trim().length >= 15,
      suggestion: 'Write a short 15+ character summary of what you offer.',
    },
    {
      id: 'slug',
      label: 'Valid canonical slug',
      passed: validateSlug(card.slug).valid,
      suggestion: 'Choose a clean lowercase slug (e.g. nesorx-ai).',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  return { score, maxScore: 100, checks };
}

const importedCardSchema = z.object({
  title: z.string().min(1).max(120),
  slug: z.string().min(3).max(48).optional(),
  templateId: z.string().optional(),
  language: z.enum(['en', 'hi', 'bilingual']).optional(),
  profile: z.object({
    fullName: z.string().min(1).max(120),
    fullNameHi: z.string().max(120).optional(),
    jobTitle: z.string().max(120).default(''),
    jobTitleHi: z.string().max(120).optional(),
    bio: z.string().max(600).default(''),
    bioHi: z.string().max(600).optional(),
  }),
  business: z.object({
    businessName: z.string().max(120).default(''),
    businessNameHi: z.string().max(120).optional(),
    tagline: z.string().max(200).optional(),
    category: z.enum(['individual', 'shop-owner', 'restaurant', 'real-estate', 'consultant', 'startup', 'corporate', 'creator']).default('startup'),
    address: z.string().max(240).default(''),
    addressHi: z.string().max(240).optional(),
    businessHours: z.string().max(120).optional(),
  }),
  contact: z.object({
    phone: z.string().max(32).default(''),
    whatsapp: z.string().max(32).default(''),
    email: z.string().max(120).default(''),
    website: z.string().max(200).optional(),
  }),
  socialLinks: z
    .array(
      z.object({
        id: z.string().max(40),
        platform: z.enum(['instagram', 'youtube', 'linkedin', 'facebook', 'x', 'telegram', 'pinterest', 'website', 'custom']),
        label: z.string().max(60),
        url: z.string().max(300),
        visible: z.boolean(),
      }),
    )
    .max(20)
    .default([]),
});

function containsUnsafeMarkup(raw: string): boolean {
  return /<script|javascript:|onerror\s*=|onload\s*=|<iframe/i.test(raw);
}

export function sanitizeCardImportJson(rawJson: string):
  | { ok: true; data: z.infer<typeof importedCardSchema> }
  | { ok: false; error: string } {
  if (!rawJson || rawJson.length > 50_000) {
    return { ok: false, error: 'JSON payload is empty or exceeds 50KB limit.' };
  }
  if (containsUnsafeMarkup(rawJson)) {
    return { ok: false, error: 'Rejected: payload contains potentially unsafe script or HTML markup.' };
  }
  try {
    const parsed = JSON.parse(rawJson);
    const result = importedCardSchema.safeParse(parsed);
    if (!result.success) {
      return { ok: false, error: 'Invalid card JSON structure: ' + result.error.issues[0]?.message };
    }
    const invalidLink = result.data.socialLinks.find((l) => !validateSafeUrl(l.url));
    if (invalidLink) {
      return { ok: false, error: `Unsafe or invalid URL in social link "${invalidLink.label}".` };
    }
    return { ok: true, data: result.data };
  } catch {
    return { ok: false, error: 'Malformed JSON file.' };
  }
}

export function calculatePlanPrice(planId: PlanId, cycle: BillingCycle): number {
  const plan = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
  if (!plan) return 0;
  return cycle === 'yearly' ? plan.yearlyPriceInr : plan.monthlyPriceInr;
}

export function formatInrFromMinor(minorUnits: number): string {
  const rupees = minorUnits / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: minorUnits % 100 === 0 ? 0 : 2,
  }).format(rupees);
}

export function buildCanonicalCardUrl(slug: string, origin?: string): string {
  const base = origin || (typeof window !== 'undefined' ? window.location.origin : 'https://nesorx.ai');
  return `${base.replace(/\/$/, '')}/card/${normalizeSlug(slug)}`;
}
