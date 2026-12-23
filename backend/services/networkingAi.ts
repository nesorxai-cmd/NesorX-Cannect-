import { GoogleGenAI } from '@google/genai';
import type { CrmLead, LeadEnrichment } from '../../src/types';
import { buildFollowUpMessageFallback, qualifyLeadHeuristic } from '../../src/utils/crmLogic';

const DEFAULT_MODEL = 'gemini-helium';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export interface ScannedCardData {
  name: string;
  company: string;
  jobTitle: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  address: string;
  rawText?: string;
  engine: 'gemini_vision' | 'manual_fallback';
}

export async function scanBusinessCardImage(
  imageDataUrl: string,
  hintText = '',
): Promise<ScannedCardData> {
  const ai = getGeminiClient();
  const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(imageDataUrl || '');

  if (ai && match) {
    try {
      const mimeType = match[1];
      const base64Data = match[2];
      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        input: [
          {
            type: 'user_input',
            content: [
              {
                type: 'image',
                data: base64Data,
                mime_type: mimeType,
              },
              {
                type: 'text',
                text: `Extract contact details from this business card photo. Respond ONLY with a valid JSON object using keys: name, company, jobTitle, phone, whatsapp, email, website, address. Leave missing keys as empty string "".${hintText ? ` Extra hint: ${hintText.slice(0, 200)}` : ''}`,
              },
            ],
          },
        ],
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const parsed = extractJsonObject(interaction.output_text || '');
      if (parsed) {
        const phone = String(parsed.phone || '').trim();
        return {
          name: String(parsed.name || '').trim(),
          company: String(parsed.company || '').trim(),
          jobTitle: String(parsed.jobTitle || '').trim(),
          phone,
          whatsapp: String(parsed.whatsapp || phone).trim(),
          email: String(parsed.email || '').trim(),
          website: String(parsed.website || '').trim(),
          address: String(parsed.address || '').trim(),
          engine: 'gemini_vision',
        };
      }
    } catch {
      // Fall through cleanly to manual/regex extraction
    }
  }

  // Regex fallback on hintText so user can also paste raw OCR / text snippets
  const emailMatch = hintText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  const phoneMatch = hintText.match(/(?:\+?\d[\d\s\-()]{8,16}\d)/);
  const webMatch = hintText.match(/(?:https?:\/\/|www\.)[^\s,;]+/i);
  const firstLine = hintText.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length >= 2) || '';

  return {
    name: firstLine,
    company: '',
    jobTitle: '',
    phone: phoneMatch ? phoneMatch[0].trim() : '',
    whatsapp: phoneMatch ? phoneMatch[0].trim() : '',
    email: emailMatch ? emailMatch[0].trim() : '',
    website: webMatch ? webMatch[0].trim() : '',
    address: '',
    rawText: hintText || undefined,
    engine: 'manual_fallback',
  };
}

export async function enrichLeadWithAi(lead: CrmLead): Promise<{
  enrichment: LeadEnrichment;
  suggestedTags: string[];
  category?: string;
}> {
  const ai = getGeminiClient();
  const now = new Date().toISOString();

  if (ai) {
    try {
      const prompt = [
        `Enrich this business networking lead conservatively without fabricating personal facts.`,
        `Name: ${lead.name}`,
        `Company: ${lead.company || 'Unknown'}`,
        `Job Title: ${lead.jobTitle || 'Unknown'}`,
        `Email domain: ${lead.email?.split('@')[1] || 'Unknown'}`,
        `Website: ${lead.website || 'Unknown'}`,
        `Message/Notes: ${lead.message || lead.notes || 'None'}`,
        `Return ONLY valid JSON: {"industry":"...","companySize":"Startup/SMB/Mid-Market/Enterprise","summary":"1 crisp sentence","talkingPoints":["point 1","point 2","point 3"],"category":"Client|Partner|VIP|Vendor|Callback|Inquiry","suggestedTags":["tag1","tag2"]}`,
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const parsed = extractJsonObject(interaction.output_text || '');
      if (parsed) {
        return {
          enrichment: {
            industry: String(parsed.industry || 'General Business').slice(0, 60),
            companySize: String(parsed.companySize || 'SMB').slice(0, 40),
            summary: String(parsed.summary || '').slice(0, 240),
            talkingPoints: Array.isArray(parsed.talkingPoints)
              ? parsed.talkingPoints.map((p) => String(p).slice(0, 120)).slice(0, 4)
              : [],
            enrichedAt: now,
          },
          suggestedTags: Array.isArray(parsed.suggestedTags)
            ? parsed.suggestedTags.map((t) => String(t).slice(0, 30)).slice(0, 4)
            : [],
          category: typeof parsed.category === 'string' ? parsed.category.slice(0, 30) : undefined,
        };
      }
    } catch {
      // Fallback below
    }
  }

  const domain = lead.email?.split('@')[1] || '';
  const isPersonalEmail = /gmail|yahoo|outlook|hotmail|icloud/i.test(domain);
  const industry = /salon|spa|beauty/i.test(`${lead.company} ${lead.message}`)
    ? 'Beauty & Wellness'
    : /estate|property|builder/i.test(`${lead.company} ${lead.message}`)
      ? 'Real Estate'
      : /clinic|doctor|dental|health/i.test(`${lead.company} ${lead.message}`)
        ? 'Healthcare'
        : /cafe|restaurant|food|bistro/i.test(`${lead.company} ${lead.message}`)
          ? 'Food & Hospitality'
          : /tech|ai|software|saas/i.test(`${lead.company} ${lead.message}`)
            ? 'Technology & SaaS'
            : 'Services & Business';

  return {
    enrichment: {
      industry,
      companySize: !isPersonalEmail && domain ? 'SMB / Growing Team' : 'Founder / Solo Pro',
      summary: `${lead.name}${lead.jobTitle ? ` (${lead.jobTitle})` : ''}${lead.company ? ` at ${lead.company}` : ''} — likely ${industry} contact from ${lead.source.replace('_', ' ')}.`,
      talkingPoints: [
        `Highlight ${industry}-specific digital card templates and WhatsApp lead flow.`,
        'Offer a 2-day free trial of Pro/Business AI Sales Agent.',
        'Ask if they need NFC smart cards or team bulk cards.',
      ],
      enrichedAt: now,
    },
    suggestedTags: [industry, !isPersonalEmail && domain ? 'Corporate Email' : 'Direct Lead'],
  };
}

export async function qualifyLeadWithAi(lead: CrmLead) {
  const heuristic = qualifyLeadHeuristic({
    name: lead.name,
    company: lead.company,
    jobTitle: lead.jobTitle,
    email: lead.email,
    phone: lead.phone,
    website: lead.website,
    message: `${lead.message || ''} ${lead.notes || ''}`,
    source: lead.source,
  });

  const ai = getGeminiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        input: [
          `Score this sales lead from 0 to 100 and classify temperature (hot, warm, cold).`,
          `Lead: ${lead.name} | Title: ${lead.jobTitle || '-'} | Company: ${lead.company || '-'} | Source: ${lead.source} | Phone: ${lead.phone ? 'yes' : 'no'} | Email: ${lead.email ? 'yes' : 'no'} | DealValue: INR ${lead.dealValueInr}`,
          `Message: "${(lead.message || lead.notes || 'None').slice(0, 400)}"`,
          `Return ONLY valid JSON: {"leadScore": 0-100, "temperature": "hot|warm|cold", "category": "Client|Partner|VIP|Vendor|Callback|Inquiry", "reason": "short 1-line reason"}`,
        ].join('\n'),
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const parsed = extractJsonObject(interaction.output_text || '');
      if (parsed) {
        const rawScore = Number(parsed.leadScore);
        const leadScore = Number.isFinite(rawScore) ? Math.max(5, Math.min(100, Math.round(rawScore))) : heuristic.leadScore;
        const tempRaw = String(parsed.temperature || '').toLowerCase();
        const temperature = (['hot', 'warm', 'cold'].includes(tempRaw) ? tempRaw : heuristic.temperature) as 'hot' | 'warm' | 'cold';
        return {
          ...heuristic,
          leadScore,
          temperature,
          category: typeof parsed.category === 'string' ? parsed.category.slice(0, 30) : heuristic.category,
          qualificationReason: String(parsed.reason || heuristic.qualificationReason).slice(0, 180),
        };
      }
    } catch {
      // Fallback to heuristic
    }
  }
  return heuristic;
}

export async function generateFollowUpWithAi(
  lead: CrmLead,
  ownerBusiness: string,
  channel: 'whatsapp' | 'email' | 'sms',
  lang: 'en' | 'hi' | 'hinglish',
): Promise<{ subject?: string; body: string; engine: 'gemini' | 'template' }> {
  const ai = getGeminiClient();
  if (ai) {
    try {
      const langLabel = lang === 'hi' ? 'Hindi (Devanagari)' : lang === 'hinglish' ? 'Hinglish (casual Indian Roman Hindi + English)' : 'English';
      const prompt = [
        `Write a crisp, high-converting ${channel.toUpperCase()} follow-up message in ${langLabel}.`,
        `Sender business: ${ownerBusiness || 'Our team'}`,
        `Lead: ${lead.name} (${lead.jobTitle || ''} ${lead.company ? `at ${lead.company}` : ''})`,
        `Lead category: ${lead.category}, temperature: ${lead.temperature}, stage: ${lead.stage}`,
        `Context / inquiry: "${(lead.message || lead.notes || 'Met via digital business card').slice(0, 350)}"`,
        channel === 'email'
          ? `Return ONLY valid JSON: {"subject":"...","body":"..."}`
          : `Return ONLY valid JSON: {"body":"..."} (2-4 short mobile-friendly lines, no markdown).`,
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: DEFAULT_MODEL,
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const parsed = extractJsonObject(interaction.output_text || '');
      if (parsed && typeof parsed.body === 'string' && parsed.body.trim()) {
        return {
          subject: typeof parsed.subject === 'string' ? parsed.subject.trim() : undefined,
          body: parsed.body.trim(),
          engine: 'gemini',
        };
      }
    } catch {
      // Fallback to template
    }
  }

  const fb = buildFollowUpMessageFallback(lead, ownerBusiness, channel, lang);
  return { ...fb, engine: 'template' };
}
