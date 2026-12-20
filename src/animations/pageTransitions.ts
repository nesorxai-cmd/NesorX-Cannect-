import type { Variants } from 'framer-motion';
import { ANIMATION_CONFIG } from './animationConfig';

export type PageTransitionMode = 'fade' | 'slide' | 'scale' | 'mask';

export function getPageTransitionVariants(
  mode: PageTransitionMode = 'fade',
  reducedMotion = false,
): Variants {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.01 } },
      exit: { opacity: 0, transition: { duration: 0.01 } },
    };
  }

  const duration = ANIMATION_CONFIG.timings.pageTransition / 1000;
  const ease = ANIMATION_CONFIG.easings.easeOutExpo;

  switch (mode) {
    case 'slide':
      return {
        initial: { opacity: 0, x: 18 },
        animate: { opacity: 1, x: 0, transition: { duration, ease } },
        exit: { opacity: 0, x: -12, transition: { duration: 0.2 } },
      };
    case 'scale':
      return {
        initial: { opacity: 0, scale: 0.98 },
        animate: { opacity: 1, scale: 1, transition: { duration, ease } },
        exit: { opacity: 0, scale: 0.99, transition: { duration: 0.2 } },
      };
    case 'mask':
      return {
        initial: { opacity: 0, clipPath: 'inset(0 0 6% 0)' },
        animate: { opacity: 1, clipPath: 'inset(0 0 0% 0)', transition: { duration, ease } },
        exit: { opacity: 0, transition: { duration: 0.2 } },
      };
    case 'fade':
    default:
      return {
        initial: { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0, transition: { duration, ease } },
        exit: { opacity: 0, y: -6, transition: { duration: 0.18 } },
      };
  }
}
