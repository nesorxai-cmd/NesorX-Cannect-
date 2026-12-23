import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { api } from '../../api/client';
import type { AiBioAnalysisResult, DigitalCard } from '../../types';

interface AiBioAssistantProps {
  card: DigitalCard;
  onApplyBio: (bio: string, bioHi?: string) => void;
  onApplyTagline: (tagline: string) => void;
  onApplyJobTitle: (jobTitle: string) => void;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type BioTone = 'professional' | 'friendly' | 'crisp' | 'executive';
type BioLang = 'bilingual' | 'en' | 'hi' | 'hinglish';

export function AiBioAssistant({
  card,
  onApplyBio,
  onApplyTagline,
  onApplyJobTitle,
  notify,
}: AiBioAssistantProps) {
  const [open, setOpen] = useState(false);
  const [tone, setTone] = useState<BioTone>('professional');
  const [language, setLanguage] = useState<BioLang>(
    card.language === 'hi' ? 'hi' : card.language === 'en' ? 'en' : 'bilingual',
  );
  const [focusNotes, setFocusNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AiBioAnalysisResult | null>(null);
  const [appliedBioIdx, setAppliedBioIdx] = useState<number | null>(null);
  const [appliedTagline, setAppliedTagline] = useState<string | null>(null);

  const isPersonal = card.cardType === 'personal';

  const handleAnalyze = async () => {
    setError('');
    setLoading(true);
    setAppliedBioIdx(null);
    setAppliedTagline(null);
    try {
      const data = await api.analyzeBio({
        cardType: isPersonal ? 'personal' : 'business',
        fullName: card.profile.fullName,
        jobTitle: card.profile.jobTitle,
        businessName: isPersonal ? undefined : card.business.businessName,
        tagline: card.business.tagline,
        category: card.business.category,
        services: isPersonal
          ? []
          : (card.services || [])
              .filter((s) => s.visible && s.title?.trim())
              .map((s) => s.title.trim())
              .slice(0, 12),
        location: isPersonal ? card.personalInfo?.homeAddress ? 'India' : undefined : card.business.address,
        currentBio: card.profile.bio,
        currentBioHi: card.profile.bioHi,
        tone,
        language,
        focusNotes: focusNotes.trim() || undefined,
      });
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not analyze and generate bio right now. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const scoreColor =
    (result?.analysis.score ?? 0) >= 80
      ? 'text-emerald-500'
      : (result?.analysis.score ?? 0) >= 55
        ? 'text-amber-500'
        : 'text-red-500';

  const scoreBar =
    (result?.analysis.score ?? 0) >= 80
      ? 'bg-emerald-500'
      : (result?.analysis.score ?? 0) >= 55
        ? 'bg-amber-500'
        : 'bg-red-500';

  return (
    <div className={open ? 'rounded-2xl border border-[#4F46E5]/25 bg-[#4F46E5]/[0.04] p-4 dark:bg-[#4F46E5]/[0.06]' : 'flex items-center justify-start'}>
      <div className={open ? 'flex w-full flex-wrap items-center justify-between gap-3' : 'flex items-center'}>
        {open && (
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-[#4F46E5] dark:text-[#818CF8]" />
              <h3 className="text-xs font-bold text-zinc-900 dark:text-white">
                Fast AI Bio Writer
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
              Analyzes your {isPersonal ? 'personal profile' : 'business & services'} and writes 3 bios + taglines in seconds.
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-[#4F46E5] px-4 text-xs font-semibold text-white shadow-md shadow-[#4F46E5]/20 transition-transform hover:scale-[1.02] hover:bg-[#4338CA] active:scale-[0.98]"
        >
          <Wand2 className="h-3.5 w-3.5" />
          <span>{open ? 'Hide AI' : 'Write Bio with AI'}</span>
        </button>
      </div>

      {open && (
        <div className="mt-4 space-y-4 border-t border-[#4F46E5]/20 pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ai-bio-tone" className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                Writing Tone
              </label>
              <select
                id="ai-bio-tone"
                value={tone}
                onChange={(e) => setTone(e.target.value as BioTone)}
                className="mt-1 h-9 w-full rounded-xl border border-black/15 bg-white px-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
              >
                <option value="professional">Professional</option>
                <option value="friendly">Friendly &amp; Warm</option>
                <option value="crisp">Short &amp; Crisp</option>
                <option value="executive">Executive / Luxury</option>
              </select>
            </div>
            <div>
              <label htmlFor="ai-bio-lang" className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                Output Language
              </label>
              <select
                id="ai-bio-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value as BioLang)}
                className="mt-1 h-9 w-full rounded-xl border border-black/15 bg-white px-2.5 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
              >
                <option value="bilingual">Bilingual (English + Hindi)</option>
                <option value="en">English Only</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="hinglish">Hinglish (Roman + Hindi)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ai-bio-notes" className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
              Extra Highlights (Optional)
            </label>
            <input
              id="ai-bio-notes"
              type="text"
              value={focusNotes}
              onChange={(e) => setFocusNotes(e.target.value)}
              placeholder={
                isPersonal
                  ? 'e.g. Delhi resident, software engineer, passionate about road trips & photography'
                  : 'e.g. 10+ years experience, serving Delhi NCR, same-day support'
              }
              className="mt-1 h-9 w-full rounded-xl border border-black/15 bg-white px-3 text-xs outline-none focus:border-[#4F46E5] dark:border-white/15 dark:bg-[#090B12]"
            />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleAnalyze}
            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Writing your bio fast…</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>{result ? 'Regenerate Fast Bio' : 'Generate Bio Now'}</span>
              </>
            )}
          </button>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="space-y-4">
              {/* Analysis Card */}
              <div className="rounded-xl border border-black/10 bg-white p-3.5 dark:border-white/10 dark:bg-[#090B12]">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-zinc-900 dark:text-white">Bio Readiness Analysis</span>
                  <span className={`font-mono-data font-bold tabular-nums ${scoreColor}`}>
                    {result.analysis.score}/100
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div
                    className={`h-full transition-all duration-300 ${scoreBar}`}
                    style={{ width: `${result.analysis.score}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">{result.analysis.verdict}</p>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {result.analysis.strengths.length > 0 && (
                    <div className="rounded-lg bg-emerald-500/8 p-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        Strengths
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {result.analysis.strengths.map((s, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {result.analysis.improvements.length > 0 && (
                    <div className="rounded-lg bg-amber-500/8 p-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        Can Improve
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {result.analysis.improvements.map((s, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" />
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* Generated Bio Options */}
              {result.bios.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    Choose a Bio (1-Click Apply)
                  </p>
                  {result.bios.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-black/10 bg-white p-3.5 dark:border-white/10 dark:bg-[#090B12]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#4F46E5] dark:text-[#818CF8]">{item.label}</span>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyBio(item.bio, item.bioHi);
                            setAppliedBioIdx(idx);
                            notify(`Applied "${item.label}" bio to your card!`, 'success');
                          }}
                          className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                            appliedBioIdx === idx
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[#4F46E5]/12 text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#4F46E5] hover:text-white'
                          }`}
                        >
                          {appliedBioIdx === idx ? (
                            <>
                              <Check className="h-3 w-3" />
                              Applied
                            </>
                          ) : (
                            'Use This Bio'
                          )}
                        </button>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                        {item.bio}
                      </p>
                      {item.bioHi && (
                        <p className="mt-1.5 border-t border-black/8 pt-1.5 text-xs leading-relaxed text-zinc-500 dark:border-white/8 dark:text-zinc-400">
                          {item.bioHi}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Suggested Taglines & Headline */}
              {(result.suggestedTaglines.length > 0 || result.suggestedJobTitle) && (
                <div className="space-y-2.5 rounded-xl border border-black/10 bg-white p-3.5 dark:border-white/10 dark:bg-[#090B12]">
                  {result.suggestedJobTitle && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/8 pb-2.5 dark:border-white/8">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                          Suggested Role / Headline
                        </p>
                        <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                          {result.suggestedJobTitle}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyJobTitle(result.suggestedJobTitle!);
                          notify('Suggested headline applied!', 'success');
                        }}
                        className="h-7 shrink-0 rounded-lg border border-black/15 px-2.5 text-[11px] font-semibold hover:border-[#4F46E5] hover:text-[#4F46E5] dark:hover:text-[#818CF8] dark:border-white/15"
                      >
                        Use Headline
                      </button>
                    </div>
                  )}

                  {result.suggestedTaglines.length > 0 && (
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        Suggested Taglines (Tap to Apply)
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {result.suggestedTaglines.map((tag, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              onApplyTagline(tag);
                              setAppliedTagline(tag);
                              notify('Tagline applied to your card!', 'success');
                            }}
                            className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                              appliedTagline === tag
                                ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                                : 'border-black/12 hover:border-[#4F46E5] hover:text-[#4F46E5] dark:hover:text-[#818CF8] dark:border-white/12'
                            }`}
                          >
                            {appliedTagline === tag ? `✓ ${tag}` : tag}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
