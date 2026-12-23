import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useReducedMotionPreference } from '../../animations/accessibility';

interface PreloaderProps {
  onComplete?: () => void;
}

export function Preloader({ onComplete }: PreloaderProps) {
  const reducedMotion = useReducedMotionPreference();
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return false;
    if (sessionStorage.getItem('nx_preloader_done') === '1') return false;
    return true;
  });
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!visible) {
      onComplete?.();
      return;
    }

    if (reducedMotion) {
      sessionStorage.setItem('nx_preloader_done', '1');
      setVisible(false);
      onComplete?.();
      return;
    }

    const start = performance.now();
    const duration = 850;
    let raf = 0;

    const tick = (now: number) => {
      const pct = Math.min(100, Math.round(((now - start) / duration) * 100));
      setProgress(pct);
      if (pct < 100) {
        raf = requestAnimationFrame(tick);
      } else {
        sessionStorage.setItem('nx_preloader_done', '1');
        setTimeout(() => {
          setVisible(false);
          onComplete?.();
        }, 160);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible, reducedMotion, onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] } }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090B12] text-white"
          aria-live="polite"
          aria-label="Loading NesorX Connect Card"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35 }}
            className="flex flex-col items-center gap-5"
          >
            <svg viewBox="0 0 128 128" className="h-14 w-14" fill="none" aria-hidden="true">
              <rect width="128" height="128" rx="28" fill="#151518" />
              <rect x="6" y="6" width="116" height="116" rx="24" stroke="#4F46E5" strokeOpacity="0.45" strokeWidth="2" />
              <motion.path
                d="M34 90V38L66 76V38"
                stroke="#FFFFFF"
                strokeWidth="9"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.55, ease: 'easeOut' }}
              />
              <motion.path
                d="M78 44C88.5 52 94 60 94 64C94 68 88.5 76 78 84"
                stroke="#4F46E5"
                strokeWidth="8"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.45, delay: 0.2, ease: 'easeOut' }}
              />
            </svg>
            <div className="text-center">
              <p className="font-semibold tracking-tight text-white">NESORX CONNECT CARD</p>
              <p className="mt-1 text-xs text-zinc-400">Initializing Digital Identity Workspace</p>
            </div>
            <div className="h-1 w-48 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-[#4F46E5] transition-all duration-75"
                style={{ width: `${progress}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                sessionStorage.setItem('nx_preloader_done', '1');
                setVisible(false);
                onComplete?.();
              }}
              className="text-xs text-zinc-500 underline-offset-4 hover:text-zinc-300 hover:underline"
            >
              Skip intro
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
