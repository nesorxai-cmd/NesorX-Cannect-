import gsap from 'gsap';
import { prefersReducedMotion } from './accessibility';
import { ANIMATION_CONFIG } from './animationConfig';

export function createHeroEntranceTimeline(elements: {
  backdrop?: HTMLElement | null;
  headline?: HTMLElement | null;
  subtitle?: HTMLElement | null;
  ctas?: HTMLElement | null;
  card?: HTMLElement | null;
}): gsap.core.Timeline {
  const reduced = prefersReducedMotion();
  const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

  if (reduced) {
    const targets = Object.values(elements).filter(Boolean) as HTMLElement[];
    gsap.set(targets, { opacity: 1, y: 0, scale: 1 });
    return tl;
  }

  if (elements.backdrop) {
    tl.fromTo(elements.backdrop, { opacity: 0.5 }, { opacity: 1, duration: 0.3 }, 0);
  }
  if (elements.headline) {
    tl.fromTo(elements.headline, { opacity: 0.95, y: 12 }, { opacity: 1, y: 0, duration: 0.32 }, 0);
  }
  if (elements.subtitle) {
    tl.fromTo(elements.subtitle, { opacity: 0.9, y: 10 }, { opacity: 1, y: 0, duration: 0.32 }, 0.06);
  }
  if (elements.ctas) {
    tl.fromTo(elements.ctas, { opacity: 0.9, y: 8 }, { opacity: 1, y: 0, duration: 0.3 }, 0.1);
  }
  if (elements.card) {
    tl.fromTo(
      elements.card,
      { opacity: 0.92, scale: 0.97, y: 10 },
      { opacity: 1, scale: 1, y: 0, duration: 0.38 },
      0.06,
    );
  }

  return tl;
}
