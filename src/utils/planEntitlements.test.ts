import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_TEMPLATES, SUBSCRIPTION_PLANS } from '../constants/plans';
import {
  PLAN_ENTITLEMENTS,
  canAccessPlanTier,
  getRemainingTrialLabel,
  isTrialPlanEligible,
  resolveEffectivePlan,
} from './planEntitlements';

test('catalog defines 30 unique card templates across all 4 tiers', () => {
  assert.equal(CARD_TEMPLATES.length, 30);
  const ids = new Set(CARD_TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, 30);
  assert.equal(CARD_TEMPLATES.filter((t) => t.requiredPlan === 'free').length, 6);
  assert.equal(CARD_TEMPLATES.filter((t) => t.requiredPlan === 'pro').length, 9);
  assert.equal(CARD_TEMPLATES.filter((t) => t.requiredPlan === 'business').length, 9);
  assert.equal(CARD_TEMPLATES.filter((t) => t.requiredPlan === 'premium').length, 6);
});

test('subscription plans configure 60-day Free trial and 2-day trials on paid tiers', () => {
  const byId = Object.fromEntries(SUBSCRIPTION_PLANS.map((p) => [p.id, p]));
  assert.equal(byId.free.trialDays, 60);
  assert.equal(byId.pro.trialDays, 2);
  assert.equal(byId.business.trialDays, 2);
  assert.equal(byId.premium.trialDays, 2);
  assert.equal(PLAN_ENTITLEMENTS.free.maxPhotos, 3);
  assert.equal(PLAN_ENTITLEMENTS.premium.verifiedVipBadge, true);
  assert.equal(PLAN_ENTITLEMENTS.business.hideBranding, true);
  assert.equal(PLAN_ENTITLEMENTS.pro.leadCaptureAgent, true);
});

test('plan tier access gating works monotonically', () => {
  assert.equal(canAccessPlanTier('free', 'free'), true);
  assert.equal(canAccessPlanTier('free', 'pro'), false);
  assert.equal(canAccessPlanTier('pro', 'pro'), true);
  assert.equal(canAccessPlanTier('pro', 'business'), false);
  assert.equal(canAccessPlanTier('business', 'pro'), true);
  assert.equal(canAccessPlanTier('business', 'premium'), false);
  assert.equal(canAccessPlanTier('premium', 'premium'), true);
});

test('2-day trial eligibility prevents repeating used trials or downgrading', () => {
  assert.equal(isTrialPlanEligible('free', [], 'free'), false);
  assert.equal(isTrialPlanEligible('pro', [], 'free'), true);
  assert.equal(isTrialPlanEligible('pro', ['pro'], 'free'), false);
  assert.equal(isTrialPlanEligible('business', ['pro'], 'pro'), true);
  assert.equal(isTrialPlanEligible('pro', [], 'premium'), false);
});

test('effective plan falls back to free after expiry and formats remaining time', () => {
  const now = Date.parse('2026-12-21T10:00:00Z');
  const future = new Date(now + 26 * 3600_000).toISOString();
  const past = new Date(now - 60_000).toISOString();

  assert.equal(resolveEffectivePlan({ planId: 'pro', status: 'active', expiresAt: future }, now), 'pro');
  assert.equal(resolveEffectivePlan({ planId: 'pro', status: 'active', expiresAt: past }, now), 'free');
  assert.equal(getRemainingTrialLabel(future, now), '1d 2h left');
  assert.equal(getRemainingTrialLabel(past, now), 'Trial expired');
});
