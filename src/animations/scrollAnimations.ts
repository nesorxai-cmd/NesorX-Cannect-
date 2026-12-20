import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { prefersReducedMotion } from './accessibility';

let registered = false;

export function ensureScrollTriggerRegistered() {
  if (typeof window === 'undefined' || registered) return;
  gsap.registerPlugin(ScrollTrigger);
  registered = true;
}

export function bindScrollProgressBar(target: HTMLElement): () => void {
  if (typeof window === 'undefined' || prefersReducedMotion()) {
    target.style.transform = 'scaleX(0)';
    return () => {};
  }
  ensureScrollTriggerRegistered();
  const tween = gsap.to(target, {
    scaleX: 1,
    ease: 'none',
    scrollTrigger: {
      trigger: document.documentElement,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 0.15,
    },
  });
  return () => {
    tween.scrollTrigger?.kill();
    tween.kill();
  };
}

export function bindHorizontalTrackParallax(el: HTMLElement, speed = 0.18): () => void {
  if (typeof window === 'undefined' || prefersReducedMotion()) return () => {};
  ensureScrollTriggerRegistered();
  const tween = gsap.to(el, {
    yPercent: -speed * 100,
    ease: 'none',
    scrollTrigger: {
      trigger: el,
      start: 'top bottom',
      end: 'bottom top',
      scrub: true,
    },
  });
  return () => {
    tween.scrollTrigger?.kill();
    tween.kill();
  };
}
