import type { PlanId } from '../types';

export type AiAgentTier = 'basic' | 'sales' | 'advanced' | 'vip';

export interface PlanEntitlements {
  id: PlanId;
  rank: number;
  label: string;
  trialDays: number;
  maxCards: number;
  maxPhotos: number;
  maxServices: number;
  templateCount: number;
  aiAgentTier: AiAgentTier;
  aiAgentLabel: string;
  leadCaptureAgent: boolean;
  customAgentInstructions: boolean;
  customBookingLink: boolean;
  hideBranding: boolean;
  verifiedVipBadge: boolean;
  analyticsExport: boolean;
  prioritySupport: boolean;
}

export const PLAN_ENTITLEMENTS: Record<PlanId, PlanEntitlements> = {
  free: {
    id: 'free',
    rank: 0,
    label: 'Free',
    trialDays: 60,
    maxCards: 2,
    maxPhotos: 3,
    maxServices: 3,
    templateCount: 6,
    aiAgentTier: 'basic',
    aiAgentLabel: 'Basic Card Q&A',
    leadCaptureAgent: false,
    customAgentInstructions: false,
    customBookingLink: false,
    hideBranding: false,
    verifiedVipBadge: false,
    analyticsExport: false,
    prioritySupport: false,
  },
  pro: {
    id: 'pro',
    rank: 1,
    label: 'Pro',
    trialDays: 2,
    maxCards: 3,
    maxPhotos: 10,
    maxServices: 10,
    templateCount: 15,
    aiAgentTier: 'sales',
    aiAgentLabel: 'Smart AI Sales Agent',
    leadCaptureAgent: true,
    customAgentInstructions: false,
    customBookingLink: true,
    hideBranding: false,
    verifiedVipBadge: false,
    analyticsExport: false,
    prioritySupport: false,
  },
  business: {
    id: 'business',
    rank: 2,
    label: 'Business',
    trialDays: 2,
    maxCards: 10,
    maxPhotos: 20,
    maxServices: 20,
    templateCount: 24,
    aiAgentTier: 'advanced',
    aiAgentLabel: 'Advanced AI Agent + Custom Rules',
    leadCaptureAgent: true,
    customAgentInstructions: true,
    customBookingLink: true,
    hideBranding: true,
    verifiedVipBadge: false,
    analyticsExport: true,
    prioritySupport: true,
  },
  premium: {
    id: 'premium',
    rank: 3,
    label: 'Premium',
    trialDays: 2,
    maxCards: 999,
    maxPhotos: 24,
    maxServices: 30,
    templateCount: 30,
    aiAgentTier: 'vip',
    aiAgentLabel: 'Autonomous VIP AI Agent',
    leadCaptureAgent: true,
    customAgentInstructions: true,
    customBookingLink: true,
    hideBranding: true,
    verifiedVipBadge: true,
    analyticsExport: true,
    prioritySupport: true,
  },
};

export function getPlanRank(planId?: PlanId | null): number {
  if (!planId || !(planId in PLAN_ENTITLEMENTS)) return 0;
  return PLAN_ENTITLEMENTS[planId].rank;
}

export function getPlanEntitlements(planId?: PlanId | null): PlanEntitlements {
  if (!planId || !(planId in PLAN_ENTITLEMENTS)) return PLAN_ENTITLEMENTS.free;
  return PLAN_ENTITLEMENTS[planId];
}

export function canAccessPlanTier(currentPlan: PlanId | undefined | null, requiredPlan: PlanId): boolean {
  return getPlanRank(currentPlan) >= getPlanRank(requiredPlan);
}

export function isSubscriptionActiveNow(
  sub: { status?: string; expiresAt?: string } | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!sub || sub.status !== 'active') return false;
  if (!sub.expiresAt) return true;
  const expMs = Date.parse(sub.expiresAt);
  if (!Number.isFinite(expMs)) return true;
  return expMs > nowMs;
}

export function resolveEffectivePlan(
  sub: { planId?: PlanId; status?: string; expiresAt?: string } | null | undefined,
  nowMs = Date.now(),
): PlanId {
  if (!sub || !sub.planId) return 'free';
  return isSubscriptionActiveNow(sub, nowMs) ? sub.planId : 'free';
}

export function getRemainingTrialLabel(expiresAt?: string, nowMs = Date.now()): string | null {
  if (!expiresAt) return null;
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) return null;
  const diffMs = expMs - nowMs;
  if (diffMs <= 0) return 'Trial expired';
  const totalHours = Math.floor(diffMs / 3_600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days >= 1) return `${days}d ${hours}h left`;
  const mins = Math.max(1, Math.floor((diffMs % 3_600_000) / 60_000));
  if (totalHours >= 1) return `${totalHours}h ${mins}m left`;
  return `${mins}m left`;
}

export function isTrialPlanEligible(
  planId: PlanId,
  usedTrials: PlanId[] = [],
  activePlan: PlanId = 'free',
): boolean {
  if (planId === 'free') return false;
  if (usedTrials.includes(planId)) return false;
  if (getPlanRank(activePlan) > getPlanRank(planId)) return false;
  return true;
}

export function getTrialDurationMs(planId: PlanId): number {
  const days = PLAN_ENTITLEMENTS[planId]?.trialDays ?? 2;
  return days * 24 * 60 * 60 * 1000;
}
