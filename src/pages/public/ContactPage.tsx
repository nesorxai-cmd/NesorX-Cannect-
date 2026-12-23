import { useState, type FormEvent } from 'react';
import { Mail, MapPin, MessageCircle, Send, CheckCircle2 } from 'lucide-react';
import { BRAND_CONTACT } from '../../constants/plans';
import { PageTransition } from '../../components/animations/PageTransition';
import { api } from '../../api/client';
import { useApp } from '../../contexts/AppContext';

export function ContactPage() {
  const { notify } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.submitContact({ name, email, phone, message });
      setSubmittedRef(res.referenceId);
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
      notify('Inquiry received by NesorX AI.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="font-mono-data text-xs font-semibold uppercase tracking-widest text-[#4F46E5] dark:text-[#818CF8]">
              Contact Us
            </p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
              Speak With {BRAND_CONTACT.companyName}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Need custom corporate metal cards, bulk team onboarding, or help with your digital business card? Reach out directly.
            </p>

            <div className="mt-8 space-y-4">
              <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
                <p className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
                  <MapPin className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
                  Office Address
                </p>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  {BRAND_CONTACT.location}
                </p>
              </div>

              <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
                <p className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
                  <Mail className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />
                  Email Support
                </p>
                <a href={`mailto:${BRAND_CONTACT.email}`} className="mt-1 block text-sm text-[#4F46E5] dark:text-[#818CF8] hover:underline">
                  {BRAND_CONTACT.email}
                </a>
              </div>

              <div className="rounded-2xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#111524]">
                <p className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
                  <MessageCircle className="h-4 w-4 text-emerald-500" />
                  WhatsApp Direct
                </p>
                <a
                  href={`https://wa.me/91${BRAND_CONTACT.whatsappRaw}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 block text-sm font-medium text-emerald-500 hover:underline tabular-nums"
                >
                  {BRAND_CONTACT.whatsappFormatted}
                </a>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-black/10 bg-white p-6 sm:p-8 dark:border-white/10 dark:bg-[#111524]">
              {submittedRef ? (
                <div className="py-8 text-center">
                  <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
                  <h2 className="mt-4 text-xl font-bold text-zinc-900 dark:text-white">
                    Message Recorded
                  </h2>
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                    Reference ID: <span className="font-mono-data font-semibold">{submittedRef}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubmittedRef('')}
                    className="mt-6 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white"
                  >
                    Send Another Message
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <h2 className="text-xl font-bold text-zinc-900 dark:text-white">Send an Inquiry</h2>
                  {error && (
                    <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-500">
                      {error}
                    </div>
                  )}

                  <div>
                    <label htmlFor="contact-name" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Full Name *
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="contact-email" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Email Address *
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-phone" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Phone / WhatsApp
                      </label>
                      <input
                        id="contact-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="contact-msg" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Message *
                    </label>
                    <textarea
                      id="contact-msg"
                      rows={4}
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-black/15 bg-transparent p-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#4F46E5] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
                  >
                    <Send className="h-4 w-4" />
                    {submitting ? 'Sending…' : 'Send Message'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
