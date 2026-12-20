import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  hasPermission,
  resolveGoogleSignupRole,
  INITIAL_ADMIN_EMAIL,
  canTransitionOrderStatus,
  canTransitionPaymentStatus,
} from './security';

test('scrypt password hashing verifies matching password and rejects wrong password', () => {
  const hash = hashPassword('NesorX@2026');
  assert.equal(verifyPassword('NesorX@2026', hash), true);
  assert.equal(verifyPassword('wrong-password', hash), false);
});

test('HMAC session token validates signature and rejects expired or tampered tokens', () => {
  const token = signSessionToken({
    uid: 'user-123',
    role: 'customer',
    exp: Date.now() + 60_000,
  });
  const verified = verifySessionToken(token);
  assert.equal(verified?.uid, 'user-123');
  assert.equal(verified?.role, 'customer');

  const tampered = token.slice(0, -2) + 'xx';
  assert.equal(verifySessionToken(tampered), null);

  const expired = signSessionToken({
    uid: 'user-123',
    role: 'customer',
    exp: Date.now() - 1000,
  });
  assert.equal(verifySessionToken(expired), null);
});

test('RBAC permission enforcement prevents customer privilege escalation', () => {
  assert.equal(hasPermission('customer', ['payments.verify'], 'payments.verify'), false);
  assert.equal(hasPermission('admin', ['orders.read'], 'payments.verify'), false);
  assert.equal(hasPermission('admin', ['payments.verify'], 'payments.verify'), true);
  assert.equal(hasPermission('super_admin', [], 'admins.manage'), true);
});

test('Google signup role gating assigns super_admin only to verified initial owner when none exists', () => {
  assert.equal(resolveGoogleSignupRole(INITIAL_ADMIN_EMAIL, true, false).role, 'super_admin');
  assert.equal(resolveGoogleSignupRole(INITIAL_ADMIN_EMAIL, false, false).role, 'customer');
  assert.equal(resolveGoogleSignupRole(INITIAL_ADMIN_EMAIL, true, true).role, 'customer');
  assert.equal(resolveGoogleSignupRole('someone@example.com', true, false).role, 'customer');
});

test('order and payment state machines reject invalid transitions', () => {
  assert.equal(canTransitionOrderStatus('pending', 'confirmed'), true);
  assert.equal(canTransitionOrderStatus('delivered', 'pending'), false);
  assert.equal(canTransitionPaymentStatus('under_review', 'verified'), true);
  assert.equal(canTransitionPaymentStatus('rejected', 'verified'), false);
});
