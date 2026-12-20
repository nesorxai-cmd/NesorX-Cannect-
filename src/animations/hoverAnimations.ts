import { ANIMATION_CONFIG } from './animationConfig';

export const HOVER_PRESETS = {
  lift: {
    whileHover: { y: -4, transition: { duration: ANIMATION_CONFIG.timings.cardHover / 1000, ease: ANIMATION_CONFIG.easings.easeOutExpo } },
    whileTap: { scale: 0.985 },
  },
  scale: {
    whileHover: { scale: 1.02, transition: { duration: ANIMATION_CONFIG.timings.buttonHover / 1000, ease: ANIMATION_CONFIG.easings.easeOutExpo } },
    whileTap: { scale: 0.97 },
  },
  iconRotate: {
    whileHover: { rotate: 12, scale: 1.06, transition: { duration: ANIMATION_CONFIG.timings.iconInteraction / 1000 } },
  },
} as const;

export function computeMagneticOffset(
  pointerX: number,
  pointerY: number,
  rect: DOMRect,
  strength = 0.24,
  maxOffset = 10,
): { x: number; y: number } {
  const relX = pointerX - (rect.left + rect.width / 2);
  const relY = pointerY - (rect.top + rect.height / 2);
  const x = Math.max(-maxOffset, Math.min(maxOffset, relX * strength));
  const y = Math.max(-maxOffset, Math.min(maxOffset, relY * strength));
  return { x, y };
}
