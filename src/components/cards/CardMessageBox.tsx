import { useState, type FormEvent } from 'react';
import { Check, Loader2, MessageSquareText, Send, X } from 'lucide-react';
import { api } from '../../api/client';
import { saveCardMessageToCloud } from '../../services/firestoreSync';

interface CardMessageBoxProps {
  cardId?: string;
  cardTitle?: string;
  slug: string;
  businessName: string;
  ownerName?: string;
  accentColor: string;
  isHindi?: boolean;
  isPreview?: boolean;
  surfaceColor?: string;
}

export function CardMessageBox({
  cardId,
  cardTitle,
  slug,
  businessName,
  ownerName,
  accentColor,
  isHindi = false,
  isPreview = false,
  surfaceColor,
}: CardMessageBoxProps) {
  const recipientName = ownerName || businessName;
  const [open, setOpen] = useState(false);
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isPreview) return;
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        senderName: senderName.trim(),
        senderPhone: senderPhone.trim(),
        senderEmail: senderEmail.trim() || undefined,
        message: message.trim(),
      };
      let messageId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      let delivered = false;
      try {
        const res = await api.sendCardMessage(slug, payload);
        if (res.id) messageId = res.id;
        delivered = true;
      } catch (serverErr) {
        if (!cardId) throw serverErr;
      }
      if (cardId) {
        await saveCardMessageToCloud(cardId, {
          id: messageId,
          cardSlug: slug,
          cardTitle: cardTitle || recipientName,
          ...payload,
        });
        delivered = true;
      }
      if (!delivered) {
        throw new Error('Unable to send message right now.');
      }
      setSent(true);
      setSenderName('');
      setSenderPhone('');
      setSenderEmail('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full min-h-[50px] px-4 py-3 rounded-2xl border border-current/12 text-left flex items-center justify-between gap-3 transition-colors hover:border-current/25"
        style={{ backgroundColor: surfaceColor }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
            style={{ backgroundColor: accentColor }}
          >
            <MessageSquareText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">
              {isHindi ? 'संदेश भेजें' : 'Send a Message'}
            </div>
            <div className="text-xs opacity-65 truncate">
              {isHindi
                ? `सीधे ${recipientName} को संदेश भेजें`
                : `Sent directly to ${recipientName}`}
            </div>
          </div>
        </div>
        <span className="text-xs font-semibold shrink-0" style={{ color: accentColor }}>
          {isHindi ? 'लिखें' : 'Write'}
        </span>
      </button>
    );
  }

  return (
    <div
      className="w-full rounded-2xl border border-current/12 overflow-hidden"
      style={{ backgroundColor: surfaceColor }}
    >
      <div className="px-4 py-3 border-b border-current/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white"
            style={{ backgroundColor: accentColor }}
          >
            <MessageSquareText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold truncate">
              {isHindi ? 'सीधे संदेश भेजें' : 'Send a Message'}
            </h3>
            <p className="text-xs opacity-65 truncate">
              {isHindi ? `सीधे ${recipientName} के पास जाएगा` : `Direct message to ${recipientName}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close message form"
          className="p-2 rounded-lg opacity-65 hover:opacity-100 transition-opacity"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4">
        {isPreview ? (
          <p className="text-xs opacity-75">
            {isHindi
              ? 'यह प्रीव्यू है। कार्ड पब्लिश होने पर विज़िटर यहां से सीधे आपके डैशबोर्ड पर संदेश भेज पाएंगे।'
              : 'Preview mode — once published, visitors can send inquiries directly to your Customer Dashboard.'}
          </p>
        ) : sent ? (
          <div className="space-y-3 text-center py-2">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
              <Check className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold">
              {isHindi ? 'आपका संदेश भेज दिया गया!' : 'Message sent successfully'}
            </p>
            <p className="text-xs opacity-70">
              {isHindi
                ? `आपका संदेश सीधे ${recipientName} को मिल गया है।`
                : `Delivered directly to ${recipientName}.`}
            </p>
            <button
              type="button"
              onClick={() => setSent(false)}
              className="text-xs font-semibold hover:underline"
              style={{ color: accentColor }}
            >
              {isHindi ? 'एक और संदेश भेजें' : 'Send another message'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2.5">
            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </div>
            )}
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              placeholder={isHindi ? 'आपका नाम *' : 'Your name *'}
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-current/15 bg-transparent text-sm placeholder:opacity-65 focus:outline-none focus:ring-2 focus:ring-[#FF4D00]/40"
            />
            <input
              type="tel"
              required
              minLength={6}
              maxLength={25}
              placeholder={isHindi ? 'मोबाइल / WhatsApp नंबर *' : 'Phone / WhatsApp number *'}
              value={senderPhone}
              onChange={(e) => setSenderPhone(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-current/15 bg-transparent text-sm placeholder:opacity-65 focus:outline-none focus:ring-2 focus:ring-[#FF4D00]/40"
            />
            <input
              type="email"
              maxLength={120}
              placeholder={isHindi ? 'ईमेल (वैकल्पिक)' : 'Email (optional)'}
              value={senderEmail}
              onChange={(e) => setSenderEmail(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-current/15 bg-transparent text-sm placeholder:opacity-65 focus:outline-none focus:ring-2 focus:ring-[#FF4D00]/40"
            />
            <textarea
              required
              minLength={3}
              maxLength={1000}
              rows={3}
              placeholder={isHindi ? 'अपना संदेश लिखें... *' : 'Write your message... *'}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-current/15 bg-transparent text-sm placeholder:opacity-65 focus:outline-none focus:ring-2 focus:ring-[#FF4D00]/40 resize-none"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: accentColor }}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isHindi ? 'भेजा जा रहा है...' : 'Sending...'}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>{isHindi ? 'संदेश भेजें' : 'Send Message'}</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
