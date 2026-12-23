import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isDuplicateCardMessage,
  parseAiMessageCaptureTag,
  parseCardMessageSource,
  validateCapturedCardMessage,
} from './aiMessageCapture';

test('parseAiMessageCaptureTag extracts valid message and strips tag cleanly', () => {
  const raw = `Thank you Rahul! I have sent your message to the owner's dashboard.\n\n[[SEND_MESSAGE:{"senderName":"Rahul Verma","senderPhone":"+91 98765 43210","senderEmail":"rahul@example.com","message":"Need a quote for 20 NFC cards"}]]`;
  const result = parseAiMessageCaptureTag(raw);

  assert.equal(result.cleanReply, "Thank you Rahul! I have sent your message to the owner's dashboard.");
  assert.deepEqual(result.captured, {
    senderName: 'Rahul Verma',
    senderPhone: '+91 98765 43210',
    senderEmail: 'rahul@example.com',
    message: 'Need a quote for 20 NFC cards',
  });
});

test('parseAiMessageCaptureTag strips fenced or backtick-wrapped tags and handles inner braces', () => {
  const raw1 = "All set!\n```json\n[[SEND_MESSAGE:{\"senderName\":\"Karan\",\"senderPhone\":\"9876543210\",\"message\":\"Order {20} NFC cards\"}]]\n```";
  const r1 = parseAiMessageCaptureTag(raw1);
  assert.equal(r1.cleanReply, 'All set!');
  assert.equal(r1.captured?.senderName, 'Karan');
  assert.equal(r1.captured?.message, 'Order {20} NFC cards');

  const raw2 = 'Done! `[[SEND_MESSAGE:{"senderName":"Neha","senderPhone":"9811122233","message":"Call me back"}]]`';
  const r2 = parseAiMessageCaptureTag(raw2);
  assert.equal(r2.cleanReply, 'Done!');
  assert.equal(r2.captured?.senderName, 'Neha');
});

test('parseAiMessageCaptureTag drops invalid email while keeping valid name, phone, and message', () => {
  const raw = `Done!\n[[SEND_MESSAGE:{"senderName":"Anita","senderPhone":"9811122233","senderEmail":"not-an-email","message":"Please call me tomorrow"}]]`;
  const result = parseAiMessageCaptureTag(raw);

  assert.equal(result.cleanReply, 'Done!');
  assert.deepEqual(result.captured, {
    senderName: 'Anita',
    senderPhone: '9811122233',
    message: 'Please call me tomorrow',
  });
});

test('parseAiMessageCaptureTag strips malformed or incomplete tag without leaking raw syntax', () => {
  const raw1 = `Sure, please share your number.\n[[SEND_MESSAGE:{"senderName":"Vikram","senderPhone":`;
  const r1 = parseAiMessageCaptureTag(raw1);
  assert.equal(r1.cleanReply, 'Sure, please share your number.');
  assert.equal(r1.captured, null);

  const raw2 = `Got it!\n[[SEND_MESSAGE:{"senderName":"A","senderPhone":"123","message":"hi"}]]`;
  const r2 = parseAiMessageCaptureTag(raw2);
  assert.equal(r2.cleanReply, 'Got it!');
  assert.equal(r2.captured, null);
});

test('validateCapturedCardMessage requires at least 6 digits in phone number', () => {
  assert.equal(
    validateCapturedCardMessage({
      senderName: 'Suresh',
      senderPhone: 'callme',
      message: 'Need help',
    }),
    null,
  );
  assert.ok(
    validateCapturedCardMessage({
      senderName: 'Suresh',
      senderPhone: '9988776655',
      message: 'Need help with cards',
    }),
  );
});

test('isDuplicateCardMessage catches rapid duplicate AI/form submissions within window', () => {
  const now = Date.parse('2026-12-22T12:01:00.000Z');
  const existing = [
    {
      id: 'msg_1',
      cardId: 'card_a',
      senderPhone: '+91 98765 43210',
      message: '[Via Card AI] Need 10 cards',
      createdAt: '2026-12-22T12:00:20.000Z',
    },
  ];
  assert.ok(
    isDuplicateCardMessage(
      existing,
      { cardId: 'card_a', senderPhone: '9876543210', message: 'Need 10   cards' },
      now,
      120_000,
    ),
  );
  assert.equal(
    isDuplicateCardMessage(
      existing,
      { cardId: 'card_a', senderPhone: '9876543210', message: 'Need 10 cards' },
      now + 180_000,
      120_000,
    ),
    null,
  );
});

test('parseCardMessageSource formats AI Chat, Callback, and Direct messages cleanly', () => {
  assert.deepEqual(parseCardMessageSource('[Via Card AI] Need quote for 25 cards'), {
    source: 'ai',
    label: 'AI Chat',
    cleanMessage: 'Need quote for 25 cards',
  });
  assert.deepEqual(parseCardMessageSource('[Callback Request via AI Agent] Call after 5 PM'), {
    source: 'callback',
    label: 'Callback',
    cleanMessage: 'Call after 5 PM',
  });
  assert.deepEqual(parseCardMessageSource('Hello, nice card!'), {
    source: 'direct',
    label: 'Direct',
    cleanMessage: 'Hello, nice card!',
  });
});

test('parseAiMessageCaptureTag leaves regular replies unchanged', () => {
  const raw = 'We are open Monday to Saturday from 10 AM to 7 PM.';
  const result = parseAiMessageCaptureTag(raw);
  assert.equal(result.cleanReply, raw);
  assert.equal(result.captured, null);
});
