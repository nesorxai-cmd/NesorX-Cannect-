import type {
  CrmLead,
  DigitalCard,
  LeadSource,
  LeadTemperature,
} from '../types';
import { buildCanonicalCardUrl, formatSafeExternalUrl, validateSafeUrl } from './cardLogic';

export interface QualificationResult {
  leadScore: number;
  temperature: LeadTemperature;
  category: string;
  tags: string[];
  qualificationReason: string;
  followUpDueAt: string;
}

const HOT_KEYWORDS = [
  'price',
  'pricing',
  'cost',
  'quote',
  'quotation',
  'buy',
  'purchase',
  'book',
  'booking',
  'appointment',
  'urgent',
  'today',
  'tomorrow',
  'callback',
  'call me',
  'demo',
  'order',
  'bulk',
  'package',
  'khareed',
  'rate',
  'kitna',
  'price kya',
  'interested',
  'deal',
];

const WARM_KEYWORDS = [
  'service',
  'info',
  'details',
  'help',
  'share',
  'catalog',
  'catalogue',
  'brochure',
  'menu',
  'meeting',
  'connect',
  'partner',
  'collab',
  'office',
  'address',
  'time',
  'hours',
];

export function qualifyLeadHeuristic(
  input: {
    name?: string;
    company?: string;
    jobTitle?: string;
    email?: string;
    phone?: string;
    website?: string;
    message?: string;
    source?: LeadSource;
  },
  nowMs = Date.now(),
): QualificationResult {
  let score = 35;
  const reasons: string[] = [];
  const tags = new Set<string>();
  const text = `${input.message || ''} ${input.jobTitle || ''} ${input.company || ''}`.toLowerCase();

  if (input.phone && input.phone.replace(/[^\d]/g, '').length >= 10) {
    score += 12;
    reasons.push('Verified phone');
  }
  if (input.email && input.email.includes('@')) {
    score += 10;
    reasons.push('Email provided');
  }
  if (input.company) {
    score += 8;
    reasons.push('Business profile');
  }
  if (input.website) {
    score += 5;
  }

  const hotHits = HOT_KEYWORDS.filter((kw) => text.includes(kw));
  const warmHits = WARM_KEYWORDS.filter((kw) => text.includes(kw));

  if (input.source === 'callback') {
    score += 22;
    tags.add('Callback');
    reasons.push('Requested callback');
  } else if (input.source === 'whatsapp') {
    score += 15;
    tags.add('WhatsApp');
    reasons.push('Direct WhatsApp lead');
  } else if (input.source === 'ocr_scan') {
    score += 10;
    tags.add('Scanned Card');
    reasons.push('Paper card scan');
  }

  if (hotHits.length > 0) {
    score += Math.min(28, hotHits.length * 14);
    tags.add('High Intent');
    reasons.push(`Intent: ${hotHits.slice(0, 2).join(', ')}`);
  } else if (warmHits.length > 0) {
    score += Math.min(14, warmHits.length * 7);
    reasons.push(`Asked about: ${warmHits.slice(0, 2).join(', ')}`);
  }

  if (/founder|ceo|director|owner|head|vp|manager|partner|md\b/i.test(input.jobTitle || '')) {
    score += 12;
    tags.add('Decision Maker');
    reasons.push('Senior decision maker');
  }

  const clamped = Math.max(10, Math.min(100, score));
  const temperature: LeadTemperature =
    clamped >= 70 ? 'hot' : clamped >= 45 ? 'warm' : 'cold';

  let category = 'Inquiry';
  if (/partner|collab|agency|resell/i.test(text)) category = 'Partner';
  else if (/vendor|supplier|wholesale/i.test(text)) category = 'Vendor';
  else if (input.source === 'callback') category = 'Callback';
  else if (clamped >= 80) category = 'VIP';
  else if (hotHits.length > 0 || input.source === 'ocr_scan') category = 'Client';

  if (temperature === 'hot') tags.add('Hot Lead');

  // Automated follow-up timing: Hot = +2h, Warm = +24h, Cold = +72h
  const delayHours = temperature === 'hot' ? 2 : temperature === 'warm' ? 24 : 72;
  const followUpDueAt = new Date(nowMs + delayHours * 3_600_000).toISOString();

  return {
    leadScore: clamped,
    temperature,
    category,
    tags: Array.from(tags).slice(0, 5),
    qualificationReason: reasons.length > 0 ? reasons.join(' · ') : 'New incoming contact',
    followUpDueAt,
  };
}

export function buildFollowUpMessageFallback(
  lead: Pick<CrmLead, 'name' | 'company' | 'message' | 'category'>,
  ownerBusiness: string,
  channel: 'whatsapp' | 'email' | 'sms',
  lang: 'en' | 'hi' | 'hinglish',
): { subject?: string; body: string } {
  const firstName = (lead.name || 'there').trim().split(/\s+/)[0];
  const biz = ownerBusiness || 'our team';
  const topic = lead.message
    ? lead.message.replace(/^\[Callback Request via AI Agent\]\s*/i, '').slice(0, 80)
    : '';

  if (lang === 'hi') {
    const body =
      channel === 'email'
        ? `नमस्ते ${firstName} जी,\n\n${biz} से संपर्क करने के लिए धन्यवाद${lead.company ? ` (${lead.company})` : ''}।${topic ? ` आपने "${topic}" के बारे में पूछा था।` : ''}\n\nक्या आज या कल हम 10 मिनट की कॉल पर आपके लिए सही विकल्प साझा कर सकते हैं?\n\nसादर,\n${biz}`
        : `नमस्ते ${firstName} जी! ${biz} से बोल रहे हैं।${topic ? ` "${topic}" से जुड़े आपके संदेश के लिए धन्यवाद।` : ''} क्या हम अभी या आपकी सुविधा के समय पर कॉल कर सकते हैं?`;
    return channel === 'email'
      ? { subject: `${biz} — आपके अनुरोध पर जानकारी`, body }
      : { body };
  }

  if (lang === 'hinglish') {
    const body =
      channel === 'email'
        ? `Hi ${firstName},\n\nThank you ${biz} se connect karne ke liye${lead.company ? ` (${lead.company})` : ''}!${topic ? ` Aapne "${topic}" ke baare me pucha tha.` : ''}\n\nAap bataiye kab ek quick 5-min call schedule karein ya WhatsApp par details bhej dein?\n\nBest regards,\n${biz}`
        : `Hi ${firstName}! ${biz} se message kar rahe hain.${topic ? ` "${topic}" wali enquiry ke liye thanks!` : ''} Kya hum aapko details WhatsApp karein ya ek quick call karein?`;
    return channel === 'email'
      ? { subject: `Following up from ${biz}`, body }
      : { body };
  }

  const body =
    channel === 'email'
      ? `Hi ${firstName},\n\nThanks for connecting with ${biz}${lead.company ? ` from ${lead.company}` : ''}.${topic ? ` Regarding "${topic}", I'd love to share the exact details and options.` : ''}\n\nWould a quick 10-minute call today or tomorrow work for you?\n\nWarm regards,\n${biz}`
      : `Hi ${firstName}, thanks for connecting with ${biz}!${topic ? ` Happy to help with "${topic}".` : ''} Would you like pricing & details here on WhatsApp, or a quick call?`;

  return channel === 'email'
    ? { subject: `Quick follow-up from ${biz}`, body }
    : { body };
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '').replace(/\r?\n/g, ' ');
  // Guard against CSV formula injection in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function leadsToCsv(leads: CrmLead[]): string {
  const headers = [
    'ID',
    'Name',
    'Company',
    'Job Title',
    'Phone',
    'WhatsApp',
    'Email',
    'Website',
    'Source',
    'Category',
    'Tags',
    'Stage',
    'Temperature',
    'Score',
    'Deal Value (INR)',
    'WhatsApp Clicks',
    'Follow-up Due',
    'Follow-up Done',
    'Message / Notes',
    'Created At',
  ];

  const rows = leads.map((l) => [
    l.id,
    l.name,
    l.company || '',
    l.jobTitle || '',
    l.phone,
    l.whatsapp || '',
    l.email || '',
    l.website || '',
    l.source,
    l.category,
    (l.tags || []).join('; '),
    l.stage,
    l.temperature,
    l.leadScore,
    l.dealValueInr || 0,
    l.whatsappClicks || 0,
    l.followUpDueAt ? l.followUpDueAt.slice(0, 16).replace('T', ' ') : '',
    l.followUpDone ? 'Yes' : 'No',
    l.notes || l.message || '',
    l.createdAt.slice(0, 16).replace('T', ' '),
  ]);

  // Prepend UTF-8 BOM so Microsoft Excel renders Hindi/Devanagari cleanly
  return `\uFEFF${[headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n')}`;
}

export interface BulkCardCsvRow {
  fullName: string;
  jobTitle: string;
  department?: string;
  phone: string;
  whatsapp?: string;
  email: string;
  businessName?: string;
  slug?: string;
}

export function parseBulkCardsCsv(csvText: string): BulkCardCsvRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitLine = (line: string): string[] => {
    const cols: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cols.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());
    return cols;
  };

  const firstRow = splitLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const hasHeader =
    firstRow.includes('name') ||
    firstRow.includes('fullname') ||
    firstRow.includes('email') ||
    firstRow.includes('phone');

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const idxOf = (keys: string[], fallback: number): number => {
    if (!hasHeader) return fallback;
    const found = firstRow.findIndex((h) => keys.includes(h));
    return found >= 0 ? found : -1;
  };

  const iName = idxOf(['fullname', 'name', 'employee'], 0);
  const iTitle = idxOf(['jobtitle', 'role', 'designation', 'title'], 1);
  const iDept = idxOf(['department', 'dept', 'team'], 2);
  const iPhone = idxOf(['phone', 'mobile', 'whatsapp'], 3);
  const iEmail = idxOf(['email', 'mail'], 4);
  const iBiz = idxOf(['business', 'businessname', 'company'], 5);
  const iSlug = idxOf(['slug', 'handle'], 6);

  const parsed: BulkCardCsvRow[] = [];
  for (const line of dataLines.slice(0, 100)) {
    const cols = splitLine(line);
    const fullName = iName >= 0 ? cols[iName] || '' : '';
    const phone = iPhone >= 0 ? cols[iPhone] || '' : '';
    const email = iEmail >= 0 ? cols[iEmail] || '' : '';
    if (!fullName) continue;
    parsed.push({
      fullName,
      jobTitle: (iTitle >= 0 ? cols[iTitle] : '') || 'Team Member',
      department: iDept >= 0 ? cols[iDept] || undefined : undefined,
      phone,
      whatsapp: phone,
      email,
      businessName: iBiz >= 0 ? cols[iBiz] || undefined : undefined,
      slug: iSlug >= 0 ? cols[iSlug] || undefined : undefined,
    });
  }
  return parsed;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface SignatureOptions {
  accentColor?: string;
  showAvatar?: boolean;
  showCardLink?: boolean;
  showWhatsApp?: boolean;
  showAddress?: boolean;
  ctaText?: string;
  theme?: 'light' | 'dark';
}

export function generateEmailSignatureHtml(card: DigitalCard, opts: SignatureOptions = {}): string {
  const accent = /^#[0-9a-fA-F]{3,8}$/.test(opts.accentColor || '')
    ? opts.accentColor!
    : card.theme.accentColor || '#4F46E5';
  const isDark = opts.theme === 'dark';
  const textColor = isDark ? '#F4F4F5' : '#18181B';
  const mutedColor = isDark ? '#A1A1AA' : '#52525B';
  const bg = isDark ? '#111524' : '#FFFFFF';
  const border = isDark ? '#27272A' : '#E4E4E7';
  const cardUrl = buildCanonicalCardUrl(card.slug);
  const waDigits = (card.contact.whatsapp || card.contact.phone || '').replace(/[^\d]/g, '');
  const waHref = waDigits ? `https://wa.me/${waDigits.length === 10 ? `91${waDigits}` : waDigits}` : '';
  const safeWebsite = card.contact.website && validateSafeUrl(card.contact.website)
    ? formatSafeExternalUrl(card.contact.website)
    : '';
  const safeAvatar = card.profile.profileImage && /^https?:\/\//i.test(card.profile.profileImage)
    ? card.profile.profileImage
    : '';

  const ctaLabel = escapeHtml(opts.ctaText || 'View My Digital Card');

  return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:Arial,Helvetica,sans-serif;background:${bg};border:1px solid ${border};border-left:4px solid ${accent};border-radius:10px;padding:14px 16px;color:${textColor};max-width:520px;line-height:1.45;">
  <tr>
    ${opts.showAvatar !== false && safeAvatar ? `<td valign="top" style="padding-right:14px;"><img src="${escapeHtml(safeAvatar)}" alt="${escapeHtml(card.profile.fullName)}" width="64" height="64" style="border-radius:10px;object-fit:cover;display:block;border:2px solid ${accent};" /></td>` : ''}
    <td valign="top">
      <div style="font-size:16px;font-weight:700;color:${textColor};">${escapeHtml(card.profile.fullName)}</div>
      <div style="font-size:12px;color:${accent};font-weight:600;margin-top:2px;">${escapeHtml(card.profile.jobTitle)}${card.business.businessName ? ` · ${escapeHtml(card.business.businessName)}` : ''}</div>
      <div style="font-size:12px;color:${mutedColor};margin-top:8px;">
        ${card.contact.phone ? `<a href="tel:${escapeHtml(card.contact.phone.replace(/[^\d+]/g, ''))}" style="color:${textColor};text-decoration:none;margin-right:10px;">☎ ${escapeHtml(card.contact.phone)}</a>` : ''}
        ${card.contact.email ? `<a href="mailto:${escapeHtml(card.contact.email)}" style="color:${textColor};text-decoration:none;">✉ ${escapeHtml(card.contact.email)}</a>` : ''}
      </div>
      ${safeWebsite || (opts.showAddress !== false && card.business.address) ? `<div style="font-size:11px;color:${mutedColor};margin-top:4px;">${safeWebsite ? `<a href="${escapeHtml(safeWebsite)}" style="color:${mutedColor};text-decoration:underline;margin-right:10px;">${escapeHtml(card.contact.website || safeWebsite)}</a>` : ''}${opts.showAddress !== false && card.business.address ? `<span>${escapeHtml(card.business.address)}</span>` : ''}</div>` : ''}
      <div style="margin-top:10px;">
        ${opts.showCardLink !== false ? `<a href="${escapeHtml(cardUrl)}" style="display:inline-block;background:${accent};color:#FFFFFF;text-decoration:none;font-size:11px;font-weight:700;padding:6px 12px;border-radius:6px;margin-right:6px;">${ctaLabel}</a>` : ''}
        ${opts.showWhatsApp !== false && waHref ? `<a href="${escapeHtml(waHref)}" style="display:inline-block;background:#16A34A;color:#FFFFFF;text-decoration:none;font-size:11px;font-weight:700;padding:6px 12px;border-radius:6px;">WhatsApp</a>` : ''}
      </div>
    </td>
  </tr>
</table>`;
}
