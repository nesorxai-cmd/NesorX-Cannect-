import type { CardAnalytics, DigitalCard } from '../types';

export const CARD_TRACK_EVENTS = [
  'view',
  'qr_scan',
  'contact_save',
  'share',
  'whatsapp_click',
  'call_click',
  'email_click',
  'website_click',
  'social_click',
  'ai_question',
  'message_sent',
] as const;

export type CardTrackEvent = (typeof CARD_TRACK_EVENTS)[number];

export function isValidCardTrackEvent(value: unknown): value is CardTrackEvent {
  return typeof value === 'string' && (CARD_TRACK_EVENTS as readonly string[]).includes(value);
}

export function createEmptyAnalytics(): CardAnalytics {
  return {
    views: 0,
    qrScans: 0,
    contactSaves: 0,
    shares: 0,
    whatsappClicks: 0,
    callClicks: 0,
    emailClicks: 0,
    websiteClicks: 0,
    socialClicks: 0,
    aiQuestions: 0,
    messagesSent: 0,
  };
}

export function normalizeCardAnalytics(raw?: Partial<CardAnalytics>): CardAnalytics {
  return {
    views: Math.max(0, Number(raw?.views || 0)),
    qrScans: Math.max(0, Number(raw?.qrScans || 0)),
    contactSaves: Math.max(0, Number(raw?.contactSaves || 0)),
    shares: Math.max(0, Number(raw?.shares || 0)),
    whatsappClicks: Math.max(0, Number(raw?.whatsappClicks || 0)),
    callClicks: Math.max(0, Number(raw?.callClicks || 0)),
    emailClicks: Math.max(0, Number(raw?.emailClicks || 0)),
    websiteClicks: Math.max(0, Number(raw?.websiteClicks || 0)),
    socialClicks: Math.max(0, Number(raw?.socialClicks || 0)),
    aiQuestions: Math.max(0, Number(raw?.aiQuestions || 0)),
    messagesSent: Math.max(0, Number(raw?.messagesSent || 0)),
    lastEventAt: raw?.lastEventAt,
  };
}

export function applyTrackEvent(
  current: Partial<CardAnalytics> | undefined,
  event: CardTrackEvent,
  timestamp = new Date().toISOString(),
): CardAnalytics {
  const next = normalizeCardAnalytics(current);
  switch (event) {
    case 'view':
      next.views += 1;
      break;
    case 'qr_scan':
      next.qrScans += 1;
      next.views += 1;
      break;
    case 'contact_save':
      next.contactSaves += 1;
      break;
    case 'share':
      next.shares += 1;
      break;
    case 'whatsapp_click':
      next.whatsappClicks += 1;
      break;
    case 'call_click':
      next.callClicks += 1;
      break;
    case 'email_click':
      next.emailClicks += 1;
      break;
    case 'website_click':
      next.websiteClicks += 1;
      break;
    case 'social_click':
      next.socialClicks += 1;
      break;
    case 'ai_question':
      next.aiQuestions += 1;
      break;
    case 'message_sent':
      next.messagesSent = (next.messagesSent || 0) + 1;
      break;
  }
  next.lastEventAt = timestamp;
  return next;
}

export function aggregateCardAnalytics(cards: Array<Pick<DigitalCard, 'analytics'>>): CardAnalytics {
  return cards.reduce<CardAnalytics>((acc, card) => {
    const a = normalizeCardAnalytics(card.analytics);
    acc.views += a.views;
    acc.qrScans += a.qrScans;
    acc.contactSaves += a.contactSaves;
    acc.shares += a.shares;
    acc.whatsappClicks += a.whatsappClicks;
    acc.callClicks += a.callClicks;
    acc.emailClicks += a.emailClicks;
    acc.websiteClicks += a.websiteClicks;
    acc.socialClicks += a.socialClicks;
    acc.aiQuestions += a.aiQuestions;
    acc.messagesSent = (acc.messagesSent || 0) + (a.messagesSent || 0);
    if (a.lastEventAt && (!acc.lastEventAt || a.lastEventAt > acc.lastEventAt)) {
      acc.lastEventAt = a.lastEventAt;
    }
    return acc;
  }, createEmptyAnalytics());
}

export function computeEngagementPercent(numerator: number, views: number): number {
  if (views <= 0 || numerator <= 0) return 0;
  return Math.min(100, Math.round((numerator / views) * 100));
}
