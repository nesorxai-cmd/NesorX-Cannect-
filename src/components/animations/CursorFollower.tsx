import { useEffect, useRef } from 'react';
import { isTouchViewport, useReducedMotionPreference } from '../../animations/accessibility';

export function CursorFollower() {
  const glowRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotionPreference();

  useEffect(() => {
    if (reducedMotion || isTouchViewport() || !glowRef.current) return;
    const el = glowRef.current;
    let targetX = -400;
    let targetY = -400;
    let currentX = -400;
    let currentY = -400;
    let rafId = 0;

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      targetX = e.clientX;
      targetY = e.clientY;
    };

    const tick = () => {
      currentX += (targetX - currentX) * 0.16;
      currentY += (targetY - currentY) * 0.16;
      el.style.transform = `translate3d(${currentX - 160}px, ${currentY - 160}px, 0)`;
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  if (reducedMotion || isTouchViewport()) return null;

  return (
    <div
      ref={glowRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-10 h-80 w-80 rounded-full opacity-25 blur-3xl transition-opacity duration-300 dark:opacity-20"
      style={{
        background: 'radial-gradient(circle, rgba(79, 70, 229,0.38) 0%, rgba(79, 70, 229,0) 70%)',
      }}
    />
  );
}
