import { GoogleGenAI } from '@google/genai';
import type { CardMessage, DigitalCard, OrderRecord, PaymentRecord, SubscriptionRecord, SupportTicket } from '../../src/types';
import type { StoreDatabase, StoredUser } from '../repositories/store';
import { aggregateCardAnalytics, normalizeCardAnalytics } from '../../src/utils/analyticsLogic';
import { BRAND_CONTACT, SUBSCRIPTION_PLANS } from '../../src/constants/plans';

export interface AssistantTurn {
  role: 'user' | 'assistant';
  text: string;
}

const DEFAULT_MODEL = 'gemini-helium';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('AI Assistant is not configured yet (missing GEMINI_API_KEY in server secrets).');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function buildCardAssistantPrompt(card: DigitalCard): string {
  const visibleSections = card.sections
    .filter((s) => s.visible)
    .map((s) => `- ${s.title}${s.titleHi ? ` (${s.titleHi})` : ''}: ${s.content}${s.contentHi ? ` / ${s.contentHi}` : ''}`)
    .join('\n');

  const visibleSocials = card.socialLinks
    .filter((l) => l.visible && l.url)
    .map((l) => `- ${l.label} (${l.platform}): ${l.url}`)
    .join('\n');

  return [
    `You are the personal AI assistant exclusively for ${card.profile.fullName} (${card.business.businessName}).`,
    `STRICT SCOPE RULES:`,
    `1. ONLY answer questions about this card owner (${card.profile.fullName}), their business (${card.business.businessName}), services, contact details, address, hours, links, and bio listed below.`,
    `2. Messages sent through this card's "Send a Message" form go DIRECTLY to ${card.profile.fullName} / ${card.business.businessName}, NOT to any third-party platform.`,
    `3. DO NOT mention NesorX, NesorX AI, NESORX Connect Card, or platform pricing during normal conversation.`,
    `4. EXCEPTION: ONLY if the visitor explicitly asks who made, created, built, or designed this digital card (e.g., "ye card kisne banaya?", "who made this card?", "who built this?", "powered by?"), answer briefly that this digital business card was created using NESORX Connect Card by NesorX AI (${BRAND_CONTACT.whatsappFormatted}, ${BRAND_CONTACT.email}), and then politely invite them back to ask about ${card.profile.fullName} / ${card.business.businessName}.`,
    `5. If asked anything else unrelated to this card profile, politely explain that you can only share information about ${card.profile.fullName} / ${card.business.businessName}, and share their best contact option (phone/WhatsApp/email).`,
    `6. Reply concisely in the SAME language the visitor uses (English, Hindi, or Hinglish). Keep replies friendly, crisp, and mobile-readable (2–5 short lines).`,
    `7. Never fabricate prices, offers, or details that are not listed below.`,
    ``,
    `VERIFIED PUBLIC CARD PROFILE:`,
    `- Name: ${card.profile.fullName}${card.profile.fullNameHi ? ` (${card.profile.fullNameHi})` : ''}`,
    `- Role: ${card.profile.jobTitle}${card.profile.jobTitleHi ? ` (${card.profile.jobTitleHi})` : ''}`,
    `- Business: ${card.business.businessName}${card.business.businessNameHi ? ` (${card.business.businessNameHi})` : ''}`,
    `- Tagline: ${card.business.tagline || 'Not specified'}`,
    `- Category: ${card.business.category}`,
    `- Bio: ${card.profile.bio || 'Not specified'}${card.profile.bioHi ? ` | Hindi: ${card.profile.bioHi}` : ''}`,
    `- Phone: ${card.contact.phone || 'Not provided'}`,
    `- WhatsApp: ${card.contact.whatsapp || 'Not provided'}`,
    `- Email: ${card.contact.email || 'Not provided'}`,
    `- Website: ${card.contact.website || 'Not provided'}`,
    `- Address: ${card.business.address || 'Not provided'}${card.business.addressHi ? ` (${card.business.addressHi})` : ''}`,
    `- Business Hours: ${card.business.businessHours || 'Not provided'}`,
    visibleSections ? `Services & Sections:\n${visibleSections}` : `Services & Sections: None listed`,
    visibleSocials ? `Social Links:\n${visibleSocials}` : `Social Links: None listed`,
  ].join('\n');
}

export function buildCustomerAssistantPrompt(
  user: StoredUser,
  cards: DigitalCard[],
  orders: OrderRecord[],
  subscriptions: SubscriptionRecord[],
  tickets: SupportTicket[],
  messages: CardMessage[] = [],
): string {
  const totals = aggregateCardAnalytics(cards);
  const currentSub = subscriptions[0];
  const unreadMessages = messages.filter((m) => !m.read).length;

  const cardsSummary = cards.length
    ? cards
        .map((c) => {
          const a = normalizeCardAnalytics(c.analytics);
          return `- "${c.title}" (/card/${c.slug}, ${c.status}, template: ${c.templateId}): views=${a.views}, qrScans=${a.qrScans}, contactSaves=${a.contactSaves}, shares=${a.shares}, messages=${a.messagesSent || 0}, whatsapp=${a.whatsappClicks}, calls=${a.callClicks}, emails=${a.emailClicks}, website=${a.websiteClicks}, socials=${a.socialClicks}, aiChats=${a.aiQuestions}`;
        })
        .join('\n')
    : '- No cards created yet.';

  const messagesSummary = messages.length
    ? messages
        .slice(0, 20)
        .map(
          (m) =>
            `- [${m.read ? 'READ' : 'UNREAD'}] ${m.senderName} | Phone: ${m.senderPhone}${m.senderEmail ? ` | Email: ${m.senderEmail}` : ''} | On card: "${m.cardTitle}" (/card/${m.cardSlug}) | At: ${m.createdAt.slice(0, 16).replace('T', ' ')} | Message: "${m.message.slice(0, 240)}"`,
        )
        .join('\n')
    : '- No visitor messages received on your cards yet.';

  const ordersSummary = orders.length
    ? orders
        .map((o) => `- ${o.id}: ${o.productName} x${o.quantity}, ₹${Math.round(o.totalPriceMinor / 100)}, status=${o.status}, payment=${o.paymentStatus}`)
        .join('\n')
    : '- No hardware orders placed yet.';

  const ticketsSummary = tickets.length
    ? tickets.map((t) => `- ${t.id}: "${t.subject}" (${t.status}, ${t.priority})`).join('\n')
    : '- No open support tickets.';

  return [
    `You are the personal AI workspace assistant for customer ${user.fullName} on NESORX Connect Card.`,
    `Help them understand their card analytics (QR scans, views, contact saves, shares, clicks, messages), review who messaged them on their cards, write better bios/Hindi translations, grow leads, check their hardware orders, plan upgrades, and troubleshooting.`,
    `When the owner asks who messaged them ("kisne message kiya", "who sent messages", "latest inquiries", or details about a specific sender), ALWAYS answer accurately from the INCOMING CARD MESSAGES list below with sender name, phone, email (if any), which card, status (read/unread), and message content.`,
    `Note on Pro/Business/Premium upgrades: Upgrades are completed directly by contacting NesorX AI at ${BRAND_CONTACT.whatsappFormatted} (Call/WhatsApp) or ${BRAND_CONTACT.email}.`,
    `Note on QR & NFC: QR Code download and NFC URL copy are located inside Card Studio and My Cards — kept outside the public card for a cleaner mobile layout.`,
    `SECURITY RULE: Only reference this customer's own workspace data below. Never invent metrics or messages, and never discuss other users' data.`,
    `Reply cleanly in the user's language (English, Hindi, or Hinglish). Keep answers practical and structured.`,
    ``,
    `CUSTOMER CONTEXT:`,
    `- Name: ${user.fullName} (${user.email})`,
    `- Business: ${user.businessName || 'Not specified'}`,
    `- Current Plan: ${currentSub?.planId || 'free'} (status: ${currentSub?.status || 'active'}${currentSub?.expiresAt ? `, valid until ${currentSub.expiresAt.slice(0, 10)}` : ''})`,
    `- Total Analytics Across All Cards: views=${totals.views}, qrScans=${totals.qrScans}, contactSaves=${totals.contactSaves}, shares=${totals.shares}, messagesSent=${totals.messagesSent || messages.length}, whatsappClicks=${totals.whatsappClicks}, callClicks=${totals.callClicks}, emailClicks=${totals.emailClicks}, websiteClicks=${totals.websiteClicks}, socialClicks=${totals.socialClicks}, aiChats=${totals.aiQuestions}`,
    `- Incoming Card Messages: total=${messages.length}, unread=${unreadMessages}`,
    ``,
    `CARDS:\n${cardsSummary}`,
    ``,
    `INCOMING CARD MESSAGES (most recent first — sent directly to ${user.fullName}):\n${messagesSummary}`,
    ``,
    `HARDWARE ORDERS:\n${ordersSummary}`,
    ``,
    `SUPPORT TICKETS:\n${ticketsSummary}`,
  ].join('\n');
}

export function buildWebsiteAssistantPrompt(db: StoreDatabase): string {
  const plansSummary = SUBSCRIPTION_PLANS.map(
    (p) =>
      `- ${p.name}: ${p.monthlyPriceInr === 0 ? 'Free (60-day trial)' : `₹${p.monthlyPriceInr.toLocaleString('en-IN')}/month or ₹${p.yearlyPriceInr.toLocaleString('en-IN')}/year`} — ${p.features.join(', ')}`,
  ).join('\n');

  const productsSummary = db.products
    .filter((p) => p.active)
    .map((p) => `- ${p.name}: ₹${Math.round(p.priceMinor / 100).toLocaleString('en-IN')} (${p.description})`)
    .join('\n');

  const demoSlugs = db.cards
    .filter((c) => c.status === 'published' && c.isPublic)
    .slice(0, 6)
    .map((c) => `- ${c.business.businessName}: /card/${c.slug}`)
    .join('\n');

  return [
    `You are the official website AI assistant for ${BRAND_CONTACT.brandName} by ${BRAND_CONTACT.companyName} (Founders: ${BRAND_CONTACT.founders}).`,
    `Help website visitors understand how digital business cards, NFC cards, QR codes, direct card messaging, analytics, live demo cards, plans, and hardware products work.`,
    `KEY FACTS:`,
    `- Brand & Tagline: ${BRAND_CONTACT.brandName} — "${BRAND_CONTACT.tagline}"`,
    `- Company & Location: ${BRAND_CONTACT.companyName}, ${BRAND_CONTACT.location}`,
    `- Official Contact (Sales, Pro/Business/Premium upgrades, NFC orders, Support): Phone/WhatsApp ${BRAND_CONTACT.whatsappFormatted} | Email ${BRAND_CONTACT.email}`,
    `- Socials: Instagram @${BRAND_CONTACT.instagramHandle}, YouTube @${BRAND_CONTACT.youtubeHandle}`,
    `- How upgrades work: To upgrade to Pro, Business, or Premium, customers simply call/WhatsApp ${BRAND_CONTACT.whatsappFormatted} or email ${BRAND_CONTACT.email} — direct onboarding with no manual UPI screenshot needed.`,
    `- Card Privacy & Ownership: Every public card has its own Save Contact (vCard), Share, direct "Send a Message" box (messages go straight to that card owner's Customer Dashboard, NOT to NesorX), and a dedicated Card AI Assistant that talks strictly about that card owner.`,
    `- QR & NFC Location: QR Code download and NFC link setup live inside Card Studio and My Cards in the dashboard to keep public cards clean and fast on mobile.`,
    `- Customer Dashboard: Shows live views, QR scans, contact saves, shares, call/WhatsApp/email/website clicks, direct visitor Messages inbox, and a personal AI Assistant that knows the customer's cards and who messaged them.`,
    ``,
    `SUBSCRIPTION PLANS:\n${plansSummary}`,
    ``,
    `NFC & PRINTED CARD HARDWARE:\n${productsSummary || '- Smart NFC Cards, Printed PVC Cards, and Laser-Engraved Metal Cards (contact us for quotes).'}`,
    ``,
    `LIVE DEMO CARDS (visitors can explore at /samples):\n${demoSlugs || '- /card/nesorx-ai'}`,
    ``,
    `RULES:`,
    `- Answer concisely and warmly in the SAME language the visitor uses (English, Hindi, or Hinglish).`,
    `- Keep answers crisp (2–6 short lines). Never invent discounts, features, or prices outside the facts above.`,
    `- Encourage visitors to try a demo card at /samples, create a free account at /signup, or message ${BRAND_CONTACT.whatsappFormatted} for upgrades & custom NFC cards.`,
  ].join('\n');
}

export function buildAdminAssistantPrompt(db: StoreDatabase): string {
  const totals = aggregateCardAnalytics(db.cards);
  const topCards = [...db.cards]
    .sort((a, b) => normalizeCardAnalytics(b.analytics).views - normalizeCardAnalytics(a.analytics).views)
    .slice(0, 8)
    .map((c) => {
      const a = normalizeCardAnalytics(c.analytics);
      return `- ${c.business.businessName || c.title} (/card/${c.slug}, ${c.status}): views=${a.views}, qr=${a.qrScans}, saves=${a.contactSaves}, shares=${a.shares}, whatsapp=${a.whatsappClicks}`;
    })
    .join('\n');

  const recentInquiries = db.contactInquiries.slice(0, 8)
    .map((inq) => `- ${inq.name} (${inq.email}${inq.phone ? `, ${inq.phone}` : ''}): ${inq.message.slice(0, 140)}`)
    .join('\n');

  const openTickets = db.supportTickets
    .filter((t) => t.status !== 'closed' && t.status !== 'resolved')
    .slice(0, 8)
    .map((t) => `- ${t.id} [${t.priority}] ${t.customerName}: ${t.subject} (${t.status})`)
    .join('\n');

  const verifiedRevenue = db.payments
    .filter((p) => p.status === 'verified')
    .reduce((sum: number, p: PaymentRecord) => sum + p.amountMinor, 0);

  const pendingPayments = db.payments.filter((p) => p.status === 'under_review').length;

  const productsSummary = db.products
    .map((p) => `- ${p.name} (${p.sku}): ₹${Math.round(p.priceMinor / 100)}, stock=${p.stockAvailable ?? 'made-to-order'}, active=${p.active}`)
    .join('\n');

  return [
    `You are the Super Admin AI Copilot for NESORX Connect Card (owned by NesorX AI, Karampura, New Delhi).`,
    `You have full read access to the platform summary below. Help the admin with operations, customer insights, card growth analytics, upgrade inquiries, hardware stock, orders, support ticket replies, marketing copy, and Hindi/English communications.`,
    `Reply clearly in the admin's language (English, Hindi, or Hinglish) with concrete numbers from the snapshot below. Never fabricate figures outside this snapshot.`,
    ``,
    `PLATFORM SNAPSHOT:`,
    `- Users: total=${db.users.length}, customers=${db.users.filter((u) => u.role === 'customer').length}, active=${db.users.filter((u) => u.status === 'active').length}, suspended=${db.users.filter((u) => u.status === 'suspended').length}`,
    `- Cards: total=${db.cards.length}, published=${db.cards.filter((c) => c.status === 'published').length}, draft=${db.cards.filter((c) => c.status === 'draft').length}`,
    `- Platform-Wide Card Engagement: views=${totals.views}, qrScans=${totals.qrScans}, contactSaves=${totals.contactSaves}, shares=${totals.shares}, whatsappClicks=${totals.whatsappClicks}, calls=${totals.callClicks}, emails=${totals.emailClicks}, websiteClicks=${totals.websiteClicks}, socialClicks=${totals.socialClicks}, aiChats=${totals.aiQuestions}`,
    `- Hardware Orders: total=${db.orders.length}, pending=${db.orders.filter((o) => o.status === 'pending').length}, delivered=${db.orders.filter((o) => o.status === 'delivered').length}`,
    `- Recorded Verified Revenue: ₹${Math.round(verifiedRevenue / 100).toLocaleString('en-IN')}, pending UPI reviews=${pendingPayments}`,
    `- Active Subscriptions: ${db.subscriptions.filter((s) => s.status === 'active').length} (Pro/Biz/Premium: ${db.subscriptions.filter((s) => s.status === 'active' && s.planId !== 'free').length})`,
    `- Inquiries Count: ${db.contactInquiries.length}, Open Support Tickets: ${db.supportTickets.filter((t) => t.status !== 'closed' && t.status !== 'resolved').length}`,
    ``,
    `PRODUCTS:\n${productsSummary}`,
    ``,
    `TOP CARDS:\n${topCards || '- None yet'}`,
    ``,
    `RECENT CONTACT / UPGRADE INQUIRIES:\n${recentInquiries || '- None yet'}`,
    ``,
    `OPEN SUPPORT TICKETS:\n${openTickets || '- None'}`,
  ].join('\n');
}

export async function runGeminiAssistant({
  systemInstruction,
  message,
  history = [],
}: {
  systemInstruction: string;
  message: string;
  history?: AssistantTurn[];
}): Promise<string> {
  const ai = getGeminiClient();
  const safeHistory = history
    .slice(-8)
    .filter((turn) => turn.text && turn.text.trim().length > 0);

  const input =
    safeHistory.length === 0
      ? message.trim()
      : [
          ...safeHistory.map((turn) => ({
            type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
            content: [{ type: 'text' as const, text: turn.text.trim().slice(0, 1200) }],
          })),
          {
            type: 'user_input' as const,
            content: [{ type: 'text' as const, text: message.trim().slice(0, 1200) }],
          },
        ];

  const interaction = await ai.interactions.create({
    model: DEFAULT_MODEL,
    input,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const reply = interaction.output_text?.trim();
  if (!reply) {
    throw new Error('AI Assistant returned an empty response. Please try again.');
  }
  return reply;
}
