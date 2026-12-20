import { useEffect, useRef, type ReactNode } from 'react';
import { bindHorizontalTrackParallax } from '../../animations/scrollAnimations';
import { useReducedMotionPreference } from '../../animations/accessibility';

interface ParallaxElementProps {
  children: ReactNode;
  speed?: number;
  className?: string;
}

export function ParallaxElement({ children, speed = 0.14, className = '' }: ParallaxElementProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotionPreference();

  useEffect(() => {
    if (!ref.current || reducedMotion) return;
    return bindHorizontalTrackParallax(ref.current, speed);
  }, [speed, reducedMotion]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
