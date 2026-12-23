export interface CapturedCardMessage {
  senderName: string;
  senderPhone: string;
  senderEmail?: string;
  message: string;
}

export interface ParsedAiReply {
  cleanReply: string;
  captured: CapturedCardMessage | null;
}

export interface CardMessageSourceInfo {
  source: 'ai' | 'callback' | 'direct';
  label: string;
  cleanMessage: string;
}

// Match from [[SEND_MESSAGE: up to its closing ]] so inner braces "}" in JSON strings don't truncate early
const SEND_MESSAGE_TAG_RE = /`?\[\[SEND_MESSAGE\s*:\s*(\{[\s\S]*?\})\s*\]\]`?/gi;
const FENCED_SEND_MESSAGE_RE = /```(?:json)?\s*\[\[SEND_MESSAGE[\s\S]*?(?:\]\]|$)\s*```/gi;
const LOOSE_TAG_RE = /`?\[\[SEND_MESSAGE[\s\S]*?(\]\]|$)`?/gi;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function countDigits(value: string): number {
  const matches = value.match(/\d/g);
  return matches ? matches.length : 0;
}

function normalizePhoneDigits(phone: string): string {
  return phone.replace(/[^\d]/g, '').slice(-10);
}

function normalizeMessageText(text: string): string {
  return text
    .replace(/^\[(Via Card AI|Callback Request[^\]]*)\]\s*/i, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Validates extracted visitor contact details before saving a message to the
 * card owner's Customer Dashboard.
 */
export function validateCapturedCardMessage(raw: unknown): CapturedCardMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const senderName = typeof obj.senderName === 'string' ? obj.senderName.trim().slice(0, 100) : '';
  const senderPhone = typeof obj.senderPhone === 'string' ? obj.senderPhone.trim().slice(0, 25) : '';
  const rawEmail = typeof obj.senderEmail === 'string' ? obj.senderEmail.trim().slice(0, 120) : '';
  const message = typeof obj.message === 'string' ? obj.message.trim().slice(0, 1000) : '';

  if (senderName.length < 2) return null;
  if (senderPhone.length < 6 || countDigits(senderPhone) < 6) return null;
  if (message.length < 3) return null;

  const senderEmail = rawEmail && EMAIL_RE.test(rawEmail) ? rawEmail : undefined;

  return {
    senderName,
    senderPhone,
    ...(senderEmail ? { senderEmail } : {}),
    message,
  };
}

/**
 * Extracts and removes the hidden `[[SEND_MESSAGE:{...}]]` directive emitted by
 * the Card AI Assistant so the visitor only sees a clean natural reply while
 * the server delivers the validated message to the Customer Dashboard.
 */
export function parseAiMessageCaptureTag(rawReply: string): ParsedAiReply {
  if (typeof rawReply !== 'string' || !rawReply.trim()) {
    return { cleanReply: '', captured: null };
  }

  let captured: CapturedCardMessage | null = null;
  const matches = Array.from(rawReply.matchAll(SEND_MESSAGE_TAG_RE));
  for (const match of matches) {
    if (captured) break;
    const jsonText = match[1];
    try {
      const parsed = JSON.parse(jsonText);
      const valid = validateCapturedCardMessage(parsed);
      if (valid) {
        captured = valid;
      }
    } catch {
      // Fallback: if message text itself contained "}", try scanning to the closing "]]"
      const idx = rawReply.indexOf('[[SEND_MESSAGE');
      if (idx >= 0) {
        const startBrace = rawReply.indexOf('{', idx);
        const endTag = rawReply.indexOf(']]', idx);
        if (startBrace >= 0 && endTag > startBrace) {
          const fullJson = rawReply.slice(startBrace, endTag).trim();
          try {
            const parsed = JSON.parse(fullJson);
            const valid = validateCapturedCardMessage(parsed);
            if (valid) {
              captured = valid;
            }
          } catch {
            // Still malformed; it will be stripped from the visible reply
          }
        }
      }
    }
  }

  const cleanReply = rawReply
    .replace(FENCED_SEND_MESSAGE_RE, '')
    .replace(SEND_MESSAGE_TAG_RE, '')
    .replace(LOOSE_TAG_RE, '')
    .trim();

  return {
    cleanReply,
    captured,
  };
}

/**
 * Detects whether an incoming card message matches an already-saved message
 * from the same sender on the same card within the dedupe window.
 */
export function isDuplicateCardMessage<
  T extends { cardId: string; senderPhone: string; message: string; createdAt: string },
>(
  existing: T[],
  candidate: { cardId: string; senderPhone: string; message: string },
  nowMs: number = Date.now(),
  windowMs: number = 120_000,
): T | null {
  const targetDigits = normalizePhoneDigits(candidate.senderPhone);
  const targetText = normalizeMessageText(candidate.message);
  if (!targetDigits || !targetText) return null;

  for (const msg of existing) {
    if (msg.cardId !== candidate.cardId) continue;
    const ageMs = nowMs - (Date.parse(msg.createdAt) || 0);
    if (ageMs < 0 || ageMs > windowMs) continue;
    if (
      normalizePhoneDigits(msg.senderPhone) === targetDigits &&
      normalizeMessageText(msg.message) === targetText
    ) {
      return msg;
    }
  }
  return null;
}

/**
 * Extracts a clean display badge and readable body from a stored CardMessage.
 */
export function parseCardMessageSource(rawMessage: string): CardMessageSourceInfo {
  const text = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  if (/^\[Via Card AI\]\s*/i.test(text)) {
    return {
      source: 'ai',
      label: 'AI Chat',
      cleanMessage: text.replace(/^\[Via Card AI\]\s*/i, '').trim() || text,
    };
  }
  if (/^\[Callback Request[^\]]*\]\s*/i.test(text)) {
    return {
      source: 'callback',
      label: 'Callback',
      cleanMessage: text.replace(/^\[Callback Request[^\]]*\]\s*/i, '').trim() || text,
    };
  }
  return {
    source: 'direct',
    label: 'Direct',
    cleanMessage: text,
  };
}
