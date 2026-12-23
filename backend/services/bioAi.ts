import { GoogleGenAI } from '@google/genai';
import type { AiBioAnalysisResult, CardType } from '../../src/types';

export interface AnalyzeBioInput {
  cardType: CardType;
  fullName: string;
  jobTitle?: string;
  businessName?: string;
  tagline?: string;
  category?: string;
  services?: string[];
  location?: string;
  currentBio?: string;
  currentBioHi?: string;
  tone?: 'professional' | 'friendly' | 'crisp' | 'executive';
  language?: 'en' | 'hi' | 'bilingual' | 'hinglish';
  focusNotes?: string;
}

export class BioAiConfigError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.name = 'BioAiConfigError';
    this.statusCode = statusCode;
  }
}

const FAST_BIO_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_BIO_MODEL = 'gemini-helium';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new BioAiConfigError(
      'AI Bio Writer is not configured yet (missing GEMINI_API_KEY in server secrets).',
      503,
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

function shouldFallbackModel(err: unknown): boolean {
  const status = (err as { status?: number; statusCode?: number } | null)?.status
    ?? (err as { status?: number; statusCode?: number } | null)?.statusCode;
  if (status === 401 || status === 403) return false;
  if (status === 404 || status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (msg.includes('api key') || msg.includes('unauthorized') || msg.includes('permission') || msg.includes('forbidden')) {
    return false;
  }
  return msg.includes('not found') || msg.includes('unsupported') || msg.includes('model') || msg.includes('overloaded') || msg.includes('unavailable') || msg.includes('timeout');
}

const BIO_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    analysis: {
      type: 'object',
      properties: {
        score: { type: 'integer', description: '0-100 score.' },
        verdict: { type: 'string', description: '1-sentence verdict.' },
        strengths: {
          type: 'array',
          items: { type: 'string' },
          description: '2-3 short strengths.',
        },
        improvements: {
          type: 'array',
          items: { type: 'string' },
          description: '2-3 short fixes.',
        },
      },
      required: ['score', 'verdict', 'strengths', 'improvements'],
    },
    bios: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Style label.' },
          bio: { type: 'string', description: 'Bio (140-280 chars).' },
          bioHi: { type: 'string', description: 'Hindi (Devanagari) bio.' },
        },
        required: ['label', 'bio'],
      },
      description: '3 distinct bios.',
    },
    suggestedTaglines: {
      type: 'array',
      items: { type: 'string' },
      description: '3 taglines (<65 chars).',
    },
    suggestedJobTitle: {
      type: 'string',
      description: 'Short headline (<55 chars).',
    },
  },
  required: ['analysis', 'bios', 'suggestedTaglines'],
} as const;

export async function analyzeAndGenerateBio(input: AnalyzeBioInput): Promise<AiBioAnalysisResult> {
  const ai = getGeminiClient();
  const isPersonal = input.cardType === 'personal';
  const tone = input.tone || 'professional';
  const language = input.language || 'bilingual';

  const languageRule =
    language === 'hi'
      ? 'Write every bio and tagline in clean, natural Hindi (Devanagari script). Also put the Hindi text in bioHi.'
      : language === 'hinglish'
        ? 'Write every bio in natural, polished Hinglish (Roman script, friendly Indian business/personal style) and provide a Devanagari Hindi version in bioHi.'
        : language === 'bilingual'
          ? 'Write every bio in sharp, natural English in the "bio" field AND provide a natural Hindi (Devanagari) version in the "bioHi" field.'
          : 'Write every bio in sharp, natural English in the "bio" field. Omit bioHi.';

  const systemInstruction = [
    `Digital card copywriter for India. Return fast, crisp JSON.`,
    `1) Score bio 0-100 with 1-sentence verdict, 2-3 short strengths, 2-3 short improvements.`,
    `2) Write 3 distinct bios (140-280 chars, no hashtags, no emoji spam, no invented facts).`,
    `3) Give 3 short taglines and 1 clean headline.`,
    isPersonal
      ? `Personal identity card: dignified and individual. Never include Aadhaar, DL, PAN, RC, or ID numbers.`
      : `Business card: credible, value-focused, clear offerings.`,
    `Tone: ${tone}. ${languageRule}`,
    `Never mention NESORX or any platform name.`,
  ].join('\n');

  const userPrompt = [
    `Type: ${isPersonal ? 'Personal' : 'Business'} | Name: ${input.fullName || 'N/A'} | Role: ${input.jobTitle || 'N/A'}`,
    `Brand: ${input.businessName || 'N/A'} | Cat: ${input.category || 'N/A'} | Loc: ${input.location || 'N/A'}`,
    input.tagline ? `Tagline: ${input.tagline}` : '',
    input.services?.length ? `Services: ${input.services.slice(0, 8).join(', ')}` : '',
    `Current Bio: ${input.currentBio?.trim() || '(empty)'}`,
    input.currentBioHi?.trim() ? `Current Bio HI: ${input.currentBioHi.trim()}` : '',
    input.focusNotes?.trim() ? `Focus: ${input.focusNotes.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const runWithModel = async (model: string) =>
    ai.interactions.create({
      model,
      input: userPrompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BIO_RESPONSE_SCHEMA,
      },
      store: false,
    });

  let interaction;
  try {
    interaction = await runWithModel(FAST_BIO_MODEL);
  } catch (err) {
    if (!shouldFallbackModel(err)) throw err;
    interaction = await runWithModel(FALLBACK_BIO_MODEL);
  }

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new BioAiConfigError('AI returned an empty response. Please try again.', 502);
  }

  let parsed: AiBioAnalysisResult;
  try {
    parsed = JSON.parse(rawText) as AiBioAnalysisResult;
  } catch {
    throw new BioAiConfigError('AI returned malformed output. Please try again.', 502);
  }

  const clampScore = (val: unknown) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : 50;
    return Math.max(0, Math.min(100, n));
  };

  return {
    analysis: {
      score: clampScore(parsed?.analysis?.score),
      verdict: String(parsed?.analysis?.verdict || 'Profile analyzed.').slice(0, 240),
      strengths: Array.isArray(parsed?.analysis?.strengths)
        ? parsed.analysis.strengths.map((s) => String(s).slice(0, 180)).slice(0, 4)
        : [],
      improvements: Array.isArray(parsed?.analysis?.improvements)
        ? parsed.analysis.improvements.map((s) => String(s).slice(0, 180)).slice(0, 4)
        : [],
    },
    bios: Array.isArray(parsed?.bios)
      ? parsed.bios
          .filter((b) => b && typeof b.bio === 'string' && b.bio.trim())
          .map((b) => ({
            label: String(b.label || 'Suggested Bio').slice(0, 60),
            bio: String(b.bio).trim().slice(0, 580),
            bioHi: typeof b.bioHi === 'string' && b.bioHi.trim() ? b.bioHi.trim().slice(0, 580) : undefined,
          }))
          .slice(0, 3)
      : [],
    suggestedTaglines: Array.isArray(parsed?.suggestedTaglines)
      ? parsed.suggestedTaglines.map((t) => String(t).trim().slice(0, 140)).filter(Boolean).slice(0, 4)
      : [],
    suggestedJobTitle:
      typeof parsed?.suggestedJobTitle === 'string' && parsed.suggestedJobTitle.trim()
        ? parsed.suggestedJobTitle.trim().slice(0, 100)
        : undefined,
  };
}
