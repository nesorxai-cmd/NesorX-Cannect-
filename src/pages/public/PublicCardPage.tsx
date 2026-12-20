import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { loadPublicCardBySlugFromCloud } from '../../services/firestoreSync';
import type { DigitalCard } from '../../types';
import { DigitalCardRenderer } from '../../components/cards/DigitalCardRenderer';
import { LogoMark } from '../../components/ui/LogoMark';

export function PublicCardPage() {
  const { slug = 'nesorx-ai' } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const [card, setCard] = useState<DigitalCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const trackedRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .getPublicCard(slug)
      .then((res) => {
        if (cancelled) return;
        setCard(res.card);
        document.title = `${res.card.profile.fullName} — ${res.card.business.businessName} | NESORX`;
        const isQrScan = searchParams.get('src') === 'qr';
        const trackKey = `${slug}:${isQrScan ? 'qr' : 'view'}`;
        if (trackedRef.current !== trackKey) {
          trackedRef.current = trackKey;
          void api.trackCardEvent(slug, isQrScan ? 'qr_scan' : 'view');
        }
      })
      .catch(async (err: Error) => {
        // Fallback to persistent Firestore backup so published card links never break after server updates
        const cloudCard = await loadPublicCardBySlugFromCloud(slug).catch(() => null);
        if (cancelled) return;
        if (cloudCard) {
          setCard(cloudCard);
          setError('');
          document.title = `${cloudCard.profile.fullName} — ${cloudCard.business.businessName} | NESORX`;
          return;
        }
        setError(err.message || 'Digital card could not be loaded.');
        setCard(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, searchParams]);

  const handleTrack = (event: string) => {
    void api.trackCardEvent(slug, event);
  };

  return (
    <div className="min-h-screen bg-[#09090B] px-3 py-4 text-white sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-[460px]">
        <div className="no-print mb-4 flex items-center justify-between gap-3 px-1">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 transition-colors hover:text-white"
          >
            <LogoMark className="h-5 w-5" />
            <span className="tracking-tight">NESORX</span>
          </Link>
          <Link
            to="/signup"
            className="text-xs font-medium text-zinc-400 transition-colors hover:text-[#FF4D00]"
          >
            Create your card
          </Link>
        </div>

        {loading ? (
          <div className="animate-pulse space-y-4 rounded-3xl border border-white/10 bg-[#141417] p-6">
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-2xl bg-white/10" />
              <div className="space-y-2">
                <div className="h-4 w-36 rounded bg-white/10" />
                <div className="h-3 w-24 rounded bg-white/10" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="h-12 rounded-xl bg-white/10" />
              <div className="h-12 rounded-xl bg-white/10" />
            </div>
            <div className="h-24 rounded-xl bg-white/10" />
          </div>
        ) : error || !card ? (
          <div className="rounded-3xl border border-white/10 bg-[#141417] p-8 text-center">
            <h1 className="text-lg font-semibold">Card Unavailable</h1>
            <p className="mt-2 text-sm text-zinc-400">
              {error || 'This digital card does not exist or is unpublished.'}
            </p>
            <Link
              to="/"
              className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-[#FF4D00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E04400]"
            >
              Return Home
            </Link>
          </div>
        ) : (
          <DigitalCardRenderer card={card} previewMode="mobile" onTrack={handleTrack} />
        )}
      </div>
    </div>
  );
}
