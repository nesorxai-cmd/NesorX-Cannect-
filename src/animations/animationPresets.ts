import type { Variants } from 'framer-motion';
import { ANIMATION_CONFIG } from './animationConfig';

export type RevealDirection = 'up' | 'down' | 'left' | 'right' | 'zoom-in' | 'zoom-out' | 'blur' | 'fade';

export function createRevealVariants(
  direction: RevealDirection = 'up',
  reducedMotion = false,
  durationMs: number = ANIMATION_CONFIG.timings.scrollReveal,
): Variants {
  const duration = reducedMotion ? 0.01 : durationMs / 1000;
  const ease = ANIMATION_CONFIG.easings.easeOutExpo;

  if (reducedMotion) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: { duration: 0.01 } },
    };
  }

  const offset = 24;
  switch (direction) {
    case 'up':
      return {
        hidden: { opacity: 0, y: offset },
        visible: { opacity: 1, y: 0, transition: { duration, ease } },
      };
    case 'down':
      return {
        hidden: { opacity: 0, y: -offset },
        visible: { opacity: 1, y: 0, transition: { duration, ease } },
      };
    case 'left':
      return {
        hidden: { opacity: 0, x: offset },
        visible: { opacity: 1, x: 0, transition: { duration, ease } },
      };
    case 'right':
      return {
        hidden: { opacity: 0, x: -offset },
        visible: { opacity: 1, x: 0, transition: { duration, ease } },
      };
    case 'zoom-in':
      return {
        hidden: { opacity: 0, scale: 0.94 },
        visible: { opacity: 1, scale: 1, transition: { duration, ease } },
      };
    case 'zoom-out':
      return {
        hidden: { opacity: 0, scale: 1.05 },
        visible: { opacity: 1, scale: 1, transition: { duration, ease } },
      };
    case 'blur':
      return {
        hidden: { opacity: 0, filter: 'blur(8px)', y: 12 },
        visible: { opacity: 1, filter: 'blur(0px)', y: 0, transition: { duration, ease } },
      };
    case 'fade':
    default:
      return {
        hidden: { opacity: 0 },
        visible: { opacity: 1, transition: { duration, ease } },
      };
  }
}

export const staggerContainerVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: ANIMATION_CONFIG.stagger.standard,
    },
  },
};

export const modalVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 8 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      duration: ANIMATION_CONFIG.timings.modalEntrance / 1000,
      ease: ANIMATION_CONFIG.easings.easeOutExpo,
    },
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: 6,
    transition: { duration: 0.18 },
  },
};
