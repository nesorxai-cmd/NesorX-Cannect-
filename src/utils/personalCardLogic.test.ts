import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ensurePersonalCardSlug,
  maskAadhaar,
  maskPersonalField,
  projectPersonalInfoForPublic,
  resolveCardTypeSlug,
  stripPersonalPinHash,
  stripPersonalSlugSuffix,
} from './personalCardLogic';
import type { PersonalCardInfo } from '../types';

test('maskAadhaar keeps only last 4 digits visible', () => {
  assert.equal(maskAadhaar('1234 5678 9012'), 'XXXX XXXX 9012');
  assert.equal(maskAadhaar('998877665544'), 'XXXX XXXX 5544');
  assert.equal(maskAadhaar('12'), 'XXXX XXXX XXXX');
});

test('maskPersonalField masks driving license, PAN, passport, and DOB', () => {
  assert.match(maskPersonalField('drivingLicenseNumber', 'DL0120190012345'), /^DL01•+2345$/);
  assert.match(maskPersonalField('panNumber', 'ABCDE1234F'), /^AB•+4F$/);
  assert.match(maskPersonalField('passportNumber', 'Z1234567'), /^Z•+567$/);
  assert.equal(maskPersonalField('dateOfBirth', '1995-08-14'), '••/••/••••');
});

test('projectPersonalInfoForPublic hides hidden fields, masks masked fields, and flags pin_locked fields', () => {
  const raw: PersonalCardInfo = {
    bloodGroup: 'O+',
    allergies: 'Penicillin',
    aadhaarNumber: '4567 8901 2345',
    drivingLicenseNumber: 'MH1220200045678',
    panNumber: 'ABCDE1234F',
    homeAddress: '123 Secret Lane, Delhi',
    emergencyPinHash: 'scrypt:salt:hash',
    hasEmergencyPin: true,
    emergencyContacts: [
      { id: 'ec1', name: 'Mom', relation: 'Mother', phone: '9876543210', visible: true },
      { id: 'ec2', name: 'Hidden Friend', relation: 'Friend', phone: '9999988888', visible: false },
    ],
    documents: [
      { id: 'd1', label: 'DL Copy', imageUrl: 'https://example.com/dl.jpg', visibility: 'pin_locked' },
      { id: 'd2', label: 'Private Aadhaar', imageUrl: 'https://example.com/id.jpg', visibility: 'hidden' },
    ],
    visibility: {
      bloodGroup: 'public',
      allergies: 'public',
      aadhaarNumber: 'masked',
      drivingLicenseNumber: 'pin_locked',
      panNumber: 'hidden',
      homeAddress: 'hidden',
      emergencyContacts: 'public',
    },
  };

  const pub = projectPersonalInfoForPublic(raw)!;
  assert.equal(pub.hasLockedFields, true);
  assert.equal(pub.cardPersonal.emergencyPinHash, undefined);
  assert.equal(pub.cardPersonal.bloodGroup, 'O+');
  assert.equal(pub.cardPersonal.allergies, 'Penicillin');
  assert.equal(pub.cardPersonal.aadhaarNumber, 'XXXX XXXX 2345');
  assert.equal(pub.cardPersonal.drivingLicenseNumber, undefined);
  assert.equal(pub.cardPersonal.panNumber, undefined);
  assert.equal(pub.cardPersonal.homeAddress, undefined);
  assert.equal(pub.cardPersonal.emergencyContacts?.length, 1);
  assert.equal(pub.cardPersonal.documents, undefined);

  // When unlocked with valid PIN: pin_locked & masked IDs revealed, hidden STILL stripped!
  const unlocked = projectPersonalInfoForPublic(raw, { unlocked: true })!;
  assert.equal(unlocked.cardPersonal.drivingLicenseNumber, 'MH1220200045678');
  assert.equal(unlocked.cardPersonal.aadhaarNumber, '4567 8901 2345');
  assert.equal(unlocked.cardPersonal.documents?.length, 1);
  assert.equal(unlocked.cardPersonal.documents?.[0]?.label, 'DL Copy');
  assert.equal(unlocked.cardPersonal.panNumber, undefined);
  assert.equal(unlocked.cardPersonal.homeAddress, undefined);
});

test('hideAllSensitive hides or locks all sensitive IDs in one toggle', () => {
  const raw: PersonalCardInfo = {
    bloodGroup: 'B+',
    aadhaarNumber: '1111 2222 3333',
    drivingLicenseNumber: 'DL0420220001122',
    hideAllSensitive: true,
    hasEmergencyPin: false,
    visibility: {
      bloodGroup: 'public',
      aadhaarNumber: 'public',
      drivingLicenseNumber: 'public',
    },
  };

  const pub = projectPersonalInfoForPublic(raw)!;
  assert.equal(pub.cardPersonal.bloodGroup, 'B+');
  assert.equal(pub.cardPersonal.aadhaarNumber, undefined);
  assert.equal(pub.cardPersonal.drivingLicenseNumber, undefined);
});

test('stripPersonalPinHash removes secret hash from owner-facing payload', () => {
  const safe = stripPersonalPinHash({
    bloodGroup: 'A+',
    emergencyPinHash: 'secret-hash',
    newEmergencyPin: '1234',
  });
  assert.equal(safe?.emergencyPinHash, undefined);
  assert.equal(safe?.newEmergencyPin, undefined);
  assert.equal(safe?.hasEmergencyPin, true);
});

test('ensurePersonalCardSlug appends -personal once and respects max length', () => {
  assert.equal(ensurePersonalCardSlug('rahul-verma'), 'rahul-verma-personal');
  assert.equal(ensurePersonalCardSlug('rahul-verma-personal'), 'rahul-verma-personal');
  assert.equal(ensurePersonalCardSlug('Rahul Verma!'), 'rahul-verma-personal');
  assert.equal(ensurePersonalCardSlug('', 'Priya Sharma'), 'priya-sharma-personal');
  const longSlug = ensurePersonalCardSlug('a-very-long-business-card-slug-exceeding-forty-eight-characters');
  assert.equal(longSlug.endsWith('-personal'), true);
  assert.equal(longSlug.length <= 48, true);
});

test('stripPersonalSlugSuffix and resolveCardTypeSlug toggle business and personal URLs cleanly', () => {
  assert.equal(stripPersonalSlugSuffix('rahul-verma-personal'), 'rahul-verma');
  assert.equal(stripPersonalSlugSuffix('rahul-verma-personal-personal'), 'rahul-verma');
  assert.equal(stripPersonalSlugSuffix('rahul-verma'), 'rahul-verma');
  assert.equal(resolveCardTypeSlug('rahul-verma', 'personal'), 'rahul-verma-personal');
  assert.equal(resolveCardTypeSlug('rahul-verma-personal', 'business'), 'rahul-verma');
});
