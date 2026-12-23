import { useState, type FormEvent } from 'react';
import { Check, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { api } from '../../api/client';
import { saveUpgradeRequestToCloud } from '../../services/firestoreSync';
import { BRAND_CONTACT } from '../../constants/plans';
import type { BillingCycle, PlanId } from '../../types';

interface ContactUpgradeCardProps {
  planId: Exclude<PlanId, 'free'>;
  planName: string;
  cycle: BillingCycle;
  amountInr: number;
  defaultName?: string;
  defaultEmail?: string;
  defaultPhone?: string;
  onSubmitted?: (refId: string) => void;
}

export function ContactUpgradeCard({
  planId,
  planName,
  cycle,
  amountInr,
  defaultName = '',
  defaultEmail = '',
  defaultPhone = '',
  onSubmitted,
}: ContactUpgradeCardProps) {
  const [name, setName] = useState(defaultName);
  const [email, setEmail] = useState(defaultEmail);
  const [phone, setPhone] = useState(defaultPhone);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [referenceId, setReferenceId] = useState<string | null>(null);

  const phoneDigits = `91${BRAND_CONTACT.whatsappRaw}`;
  const telHref = `tel:${BRAND_CONTACT.whatsappFormatted.replace(/[^\d+]/g, '')}`;
  const prefillMessage = `Hello NesorX AI, I want to upgrade to the ${planName} plan (${cycle}, ₹${amountInr.toLocaleString('en-IN')}).${defaultEmail ? ` My email: ${defaultEmail}.` : ''}`;
  const whatsappHref = `https://wa.me/${phoneDigits}?text=${encodeURIComponent(prefillMessage)}`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.submitUpgradeInquiry({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        planId,
        billingCycle: cycle,
        note: note.trim() || undefined,
      });
      const nowIso = new Date().toISOString();
      void saveUpgradeRequestToCloud(
        res.request || {
          id: res.referenceId,
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          planId,
          billingCycle: cycle,
          amountInr,
          note: note.trim() || undefined,
          status: 'pending',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      );
      setReferenceId(res.referenceId);
      setNote('');
      onSubmitted?.(res.referenceId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send request right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-white/10 dark:bg-[#141417]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-white/10">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
            Contact Us to Activate {planName}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Call or message our team directly to activate your {planName} ({cycle}) plan. No UPI form needed.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-2xl font-bold tabular-nums text-[#4F46E5] dark:text-[#818CF8]">
            ₹{amountInr.toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-zinc-500">{cycle === 'yearly' ? 'per year' : 'per month'}</p>
        </div>
      </div>

      {/* Direct Contact Details */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <a
          href={telHref}
          className="flex min-h-[54px] items-center gap-3 rounded-xl border border-zinc-200 px-4 py-3 text-sm transition-colors hover:border-[#4F46E5] dark:border-white/10"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#4F46E5]/10 text-[#4F46E5] dark:text-[#818CF8]">
            <Phone className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-zinc-500">Call Direct</p>
            <p className="font-semibold tabular-nums text-zinc-900 dark:text-white truncate">
              {BRAND_CONTACT.whatsappFormatted}
            </p>
          </div>
        </a>

        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-[54px] items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-sm transition-colors hover:border-emerald-500"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <MessageCircle className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-emerald-700 dark:text-emerald-400">WhatsApp Upgrade</p>
            <p className="font-semibold text-zinc-900 dark:text-white truncate">
              Message about {planName}
            </p>
          </div>
        </a>

        <a
          href={`mailto:${BRAND_CONTACT.email}?subject=${encodeURIComponent(`NESORX ${planName} Plan Upgrade (${cycle})`)}`}
          className="flex min-h-[54px] items-center gap-3 rounded-xl border border-zinc-200 px-4 py-3 text-sm transition-colors hover:border-zinc-400 dark:border-white/10"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200">
            <Mail className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-zinc-500">Email</p>
            <p className="font-medium text-zinc-900 dark:text-white truncate">
              {BRAND_CONTACT.email}
            </p>
          </div>
        </a>

        <div className="flex min-h-[54px] items-center gap-3 rounded-xl border border-zinc-200 px-4 py-3 text-sm dark:border-white/10">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200">
            <MapPin className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-zinc-500">Office</p>
            <p className="font-medium text-zinc-900 dark:text-white truncate">
              {BRAND_CONTACT.location}
            </p>
          </div>
        </div>
      </div>

      {/* Optional Callback Request Form */}
      <div className="mt-6 border-t border-zinc-200 pt-5 dark:border-white/10">
        {referenceId ? (
          <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-700 dark:text-emerald-300">
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Upgrade request received ({referenceId})</p>
              <p className="mt-0.5 text-xs opacity-90">
                Our team will call or WhatsApp you shortly. You can also reach us directly at {BRAND_CONTACT.whatsappFormatted}.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm font-semibold text-zinc-900 dark:text-white">
              Or request a callback
            </p>
            {error && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
                {error}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                required
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 outline-none focus:border-[#4F46E5] dark:border-white/10 dark:bg-[#090B12] dark:text-white"
              />
              <input
                type="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 outline-none focus:border-[#4F46E5] dark:border-white/10 dark:bg-[#090B12] dark:text-white"
              />
              <input
                type="tel"
                required
                minLength={8}
                placeholder="Mobile / WhatsApp number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 outline-none focus:border-[#4F46E5] dark:border-white/10 dark:bg-[#090B12] dark:text-white"
              />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                placeholder="Optional note (e.g. number of cards needed)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="h-11 flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 outline-none focus:border-[#4F46E5] dark:border-white/10 dark:bg-[#090B12] dark:text-white"
              />
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] shrink-0 rounded-xl bg-[#4F46E5] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] disabled:opacity-60"
              >
                {submitting ? 'Sending...' : 'Request Callback'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
