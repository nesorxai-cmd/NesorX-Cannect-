import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateCardAnalytics,
  applyTrackEvent,
  computeEngagementPercent,
  isValidCardTrackEvent,
} from './analyticsLogic';

test('isValidCardTrackEvent accepts known events and rejects unknown strings', () => {
  assert.equal(isValidCardTrackEvent('qr_scan'), true);
  assert.equal(isValidCardTrackEvent('contact_save'), true);
  assert.equal(isValidCardTrackEvent('share'), true);
  assert.equal(isValidCardTrackEvent('ai_question'), true);
  assert.equal(isValidCardTrackEvent('message_sent'), true);
  assert.equal(isValidCardTrackEvent('hack_event'), false);
  assert.equal(isValidCardTrackEvent(null), false);
});

test('applyTrackEvent increments qr_scan alongside views and records timestamp', () => {
  const afterQr = applyTrackEvent(undefined, 'qr_scan', '2026-12-20T00:00:00.000Z');
  assert.equal(afterQr.qrScans, 1);
  assert.equal(afterQr.views, 1);
  assert.equal(afterQr.lastEventAt, '2026-12-20T00:00:00.000Z');

  const afterSave = applyTrackEvent(afterQr, 'contact_save', '2026-12-20T00:01:00.000Z');
  assert.equal(afterSave.contactSaves, 1);
  assert.equal(afterSave.views, 1);
  assert.equal(afterSave.qrScans, 1);

  const afterMsg = applyTrackEvent(afterSave, 'message_sent', '2026-12-20T00:02:00.000Z');
  assert.equal(afterMsg.messagesSent, 1);
});

test('aggregateCardAnalytics sums totals across multiple cards and keeps latest event timestamp', () => {
  const total = aggregateCardAnalytics([
    {
      analytics: {
        views: 10,
        qrScans: 4,
        contactSaves: 3,
        shares: 2,
        whatsappClicks: 5,
        callClicks: 1,
        emailClicks: 0,
        websiteClicks: 2,
        socialClicks: 1,
        aiQuestions: 2,
        lastEventAt: '2026-12-19T10:00:00.000Z',
      },
    },
    {
      analytics: {
        views: 5,
        qrScans: 2,
        contactSaves: 2,
        shares: 1,
        whatsappClicks: 1,
        callClicks: 2,
        emailClicks: 1,
        websiteClicks: 0,
        socialClicks: 3,
        aiQuestions: 1,
        lastEventAt: '2026-12-20T12:00:00.000Z',
      },
    },
  ]);

  assert.equal(total.views, 15);
  assert.equal(total.qrScans, 6);
  assert.equal(total.contactSaves, 5);
  assert.equal(total.shares, 3);
  assert.equal(total.whatsappClicks, 6);
  assert.equal(total.callClicks, 3);
  assert.equal(total.aiQuestions, 3);
  assert.equal(total.lastEventAt, '2026-12-20T12:00:00.000Z');
  assert.equal(computeEngagementPercent(total.contactSaves, total.views), 33);
  assert.equal(computeEngagementPercent(5, 0), 0);
});
