import type {
  CardType,
  PersonalCardInfo,
  PersonalDocumentPhoto,
  PersonalFieldVisibility,
} from '../types';
import { normalizeSlug } from './cardLogic';

export const PERSONAL_SLUG_SUFFIX = '-personal';

/**
 * Ensures a Personal Card slug always ends with "-personal" without duplicating it.
 * Keeps total length <= 48 characters so slugs stay valid.
 */
export function ensurePersonalCardSlug(rawSlug: string, fallbackName?: string): string {
  let clean = normalizeSlug(rawSlug || '');
  if (!clean && fallbackName) {
    clean = normalizeSlug(fallbackName);
  }
  if (!clean) {
    clean = 'my-card';
  }
  if (clean.endsWith(PERSONAL_SLUG_SUFFIX)) {
    return clean.slice(0, 48);
  }
  const base = stripPersonalSlugSuffix(clean);
  const maxBase = 48 - PERSONAL_SLUG_SUFFIX.length;
  const trimmedBase = base.slice(0, maxBase).replace(/-+$/g, '') || 'card';
  return `${trimmedBase}${PERSONAL_SLUG_SUFFIX}`;
}

/**
 * Strips any trailing "-personal" suffix when switching back to a Business Card slug.
 */
export function stripPersonalSlugSuffix(rawSlug: string): string {
  let clean = normalizeSlug(rawSlug || '');
  while (clean.endsWith(PERSONAL_SLUG_SUFFIX)) {
    clean = clean.slice(0, -PERSONAL_SLUG_SUFFIX.length).replace(/-+$/g, '');
  }
  return clean || 'my-card';
}

/**
 * Applies the URL slug convention automatically for the selected card type.
 */
export function resolveCardTypeSlug(
  rawSlug: string,
  cardType: CardType | undefined,
  fallbackName?: string,
): string {
  if (cardType === 'personal') {
    return ensurePersonalCardSlug(rawSlug, fallbackName);
  }
  return stripPersonalSlugSuffix(rawSlug || fallbackName || '');
}

export const PERSONAL_SENSITIVE_FIELDS = [
  'aadhaarNumber',
  'drivingLicenseNumber',
  'panNumber',
  'voterIdNumber',
  'passportNumber',
  'vehicleRcNumber',
  'vehicleInsuranceNumber',
  'healthInsurancePolicy',
  'dateOfBirth',
  'fatherOrSpouseName',
  'homeAddress',
  'homeAddressHi',
] as const;

export const PERSONAL_STRING_FIELDS = [
  'dateOfBirth',
  'gender',
  'nationality',
  'fatherOrSpouseName',
  'homeAddress',
  'homeAddressHi',
  'bloodGroup',
  'allergies',
  'medicalConditions',
  'medications',
  'doctorOrHospital',
  'healthInsuranceProvider',
  'healthInsurancePolicy',
  'aadhaarNumber',
  'drivingLicenseNumber',
  'drivingLicenseExpiry',
  'drivingLicenseClass',
  'panNumber',
  'voterIdNumber',
  'passportNumber',
  'passportExpiry',
  'vehicleRcNumber',
  'vehicleMakeModel',
  'vehicleInsuranceNumber',
  'vehicleInsuranceExpiry',
  'pucExpiry',
] as const;

export type PersonalStringField = (typeof PERSONAL_STRING_FIELDS)[number];

export const DEFAULT_PERSONAL_VISIBILITY: Record<string, PersonalFieldVisibility> = {
  // Emergency medical info defaults to public so responders can act quickly
  bloodGroup: 'public',
  allergies: 'public',
  medicalConditions: 'public',
  medications: 'public',
  organDonor: 'public',
  doctorOrHospital: 'public',
  emergencyContacts: 'public',
  healthInsuranceProvider: 'hidden',
  healthInsurancePolicy: 'masked',

  // Official IDs default to masked for privacy
  aadhaarNumber: 'masked',
  drivingLicenseNumber: 'masked',
  drivingLicenseExpiry: 'public',
  drivingLicenseClass: 'public',
  panNumber: 'masked',
  voterIdNumber: 'masked',
  passportNumber: 'masked',
  passportExpiry: 'public',
  vehicleRcNumber: 'public',
  vehicleMakeModel: 'public',
  vehicleInsuranceNumber: 'masked',
  vehicleInsuranceExpiry: 'public',
  pucExpiry: 'public',

  // Extra personal fields default to hidden
  dateOfBirth: 'hidden',
  gender: 'hidden',
  nationality: 'hidden',
  fatherOrSpouseName: 'hidden',
  homeAddress: 'hidden',
  homeAddressHi: 'hidden',
};

export function maskAadhaar(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return 'XXXX XXXX XXXX';
  const last4 = digits.slice(-4);
  return `XXXX XXXX ${last4}`;
}

export function maskGenericId(raw: string, keepStart = 2, keepEnd = 4): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (clean.length <= keepEnd) {
    return '•'.repeat(Math.max(4, clean.length));
  }
  if (clean.length <= keepStart + keepEnd) {
    return `${'•'.repeat(clean.length - keepEnd)}${clean.slice(-keepEnd)}`;
  }
  const maskedLen = Math.min(8, Math.max(3, clean.length - keepStart - keepEnd));
  return `${clean.slice(0, keepStart)}${'•'.repeat(maskedLen)}${clean.slice(-keepEnd)}`;
}

export function maskPersonalField(field: PersonalStringField, raw: string): string {
  if (!raw.trim()) return '';
  switch (field) {
    case 'aadhaarNumber':
      return maskAadhaar(raw);
    case 'drivingLicenseNumber':
      return maskGenericId(raw, 4, 4);
    case 'panNumber':
      return maskGenericId(raw, 2, 2);
    case 'passportNumber':
      return maskGenericId(raw, 1, 3);
    case 'voterIdNumber':
      return maskGenericId(raw, 3, 3);
    case 'vehicleRcNumber':
      return maskGenericId(raw, 4, 4);
    case 'healthInsurancePolicy':
    case 'vehicleInsuranceNumber':
      return maskGenericId(raw, 2, 4);
    case 'dateOfBirth':
      return '••/••/••••';
    case 'homeAddress':
    case 'homeAddressHi':
    case 'fatherOrSpouseName':
      return 'Hidden by owner';
    default:
      return raw;
  }
}

export function getFieldVisibility(
  info: PersonalCardInfo | undefined,
  field: string,
): PersonalFieldVisibility {
  const configured = info?.visibility?.[field] || DEFAULT_PERSONAL_VISIBILITY[field] || 'public';
  if (info?.hideAllSensitive && (PERSONAL_SENSITIVE_FIELDS as readonly string[]).includes(field)) {
    return info.emergencyPinHash || info.hasEmergencyPin ? 'pin_locked' : 'hidden';
  }
  return configured;
}

export interface PublicPersonalProjection {
  cardPersonal: PersonalCardInfo;
  hasLockedFields: boolean;
}

/**
 * Strips hidden and PIN-locked personal fields and masks masked fields
 * BEFORE sending a card to any public visitor or saving public previews.
 */
export function projectPersonalInfoForPublic(
  info: PersonalCardInfo | undefined,
  options?: { unlocked?: boolean },
): PublicPersonalProjection | undefined {
  if (!info) return undefined;
  const unlocked = Boolean(options?.unlocked);
  const out: PersonalCardInfo = {
    hideAllSensitive: Boolean(info.hideAllSensitive),
    hasEmergencyPin: Boolean(info.emergencyPinHash || info.hasEmergencyPin),
    visibility: {},
  };
  let hasLockedFields = false;

  for (const field of PERSONAL_STRING_FIELDS) {
    const val = info[field];
    if (typeof val !== 'string' || !val.trim()) continue;
    const vis = getFieldVisibility(info, field);
    if (vis === 'hidden') continue;
    if (vis === 'pin_locked') {
      if (!unlocked) {
        hasLockedFields = true;
        continue;
      }
      out[field] = val;
      out.visibility![field] = 'public';
      continue;
    }
    if (vis === 'masked') {
      const hasPin = Boolean(info.emergencyPinHash || info.hasEmergencyPin);
      out[field] = unlocked && hasPin ? val : maskPersonalField(field, val);
      out.visibility![field] = unlocked && hasPin ? 'public' : 'masked';
      continue;
    }
    out[field] = val;
    out.visibility![field] = 'public';
  }

  // organDonor boolean
  if (typeof info.organDonor === 'boolean') {
    const vis = getFieldVisibility(info, 'organDonor');
    if (vis === 'public' || (vis === 'pin_locked' && unlocked)) {
      out.organDonor = info.organDonor;
      out.visibility!.organDonor = 'public';
    } else if (vis === 'pin_locked') {
      hasLockedFields = true;
    }
  }

  // Emergency Contacts
  const ecVis = getFieldVisibility(info, 'emergencyContacts');
  if (Array.isArray(info.emergencyContacts) && info.emergencyContacts.length > 0) {
    const visibleContacts = info.emergencyContacts.filter((c) => c && c.visible && c.phone?.trim());
    if (ecVis === 'public' || (ecVis === 'pin_locked' && unlocked)) {
      if (visibleContacts.length > 0) {
        out.emergencyContacts = visibleContacts;
        out.visibility!.emergencyContacts = 'public';
      }
    } else if (ecVis === 'pin_locked' && visibleContacts.length > 0) {
      hasLockedFields = true;
    }
  }

  // Document photos (DL / RC / Aadhaar / Insurance)
  if (Array.isArray(info.documents) && info.documents.length > 0) {
    const publicDocs: PersonalDocumentPhoto[] = [];
    for (const d of info.documents) {
      if (!d || !d.imageUrl) continue;
      const hasPin = Boolean(info.emergencyPinHash || info.hasEmergencyPin);
      const docVis: PersonalFieldVisibility = info.hideAllSensitive
        ? hasPin
          ? 'pin_locked'
          : 'hidden'
        : d.visibility || 'pin_locked';
      if (docVis === 'hidden') continue;
      if (docVis === 'pin_locked') {
        if (!unlocked) {
          hasLockedFields = true;
          continue;
        }
        publicDocs.push({ ...d, visibility: 'public' });
        continue;
      }
      publicDocs.push(d);
    }
    if (publicDocs.length > 0) {
      out.documents = publicDocs;
    }
  }

  out.hasLockedFields = hasLockedFields;
  return { cardPersonal: out, hasLockedFields };
}

/**
 * Strips server-only PIN hash before returning a card to the authenticated owner.
 */
export function stripPersonalPinHash(
  info: PersonalCardInfo | undefined,
): PersonalCardInfo | undefined {
  if (!info) return undefined;
  const { emergencyPinHash, newEmergencyPin: _, clearEmergencyPin: __, ...safe } = info;
  return {
    ...safe,
    hasEmergencyPin: Boolean(emergencyPinHash || safe.hasEmergencyPin),
  };
}
