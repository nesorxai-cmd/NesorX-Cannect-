export type AnimationLoopMode =
  | 'infinite'
  | 'reverse'
  | 'ping-pong'
  | 'seamless'
  | 'once'
  | 'scroll-controlled'
  | 'hover-controlled'
  | 'interaction-controlled';

export interface MotionTimingConfig {
  duration: number; // ms
  delay?: number;
  easing: readonly [number, number, number, number] | string;
  loopMode?: AnimationLoopMode;
}

export const ANIMATION_CONFIG = {
  brand: {
    obsidian: '#0C0C0D',
    surface: '#151518',
    white: '#FFFFFF',
    accent: '#FF4D00',
  },
  timings: {
    buttonHover: 180,
    iconInteraction: 220,
    cardHover: 280,
    modalEntrance: 280,
    pageTransition: 360,
    textReveal: 580,
    scrollReveal: 620,
    heroEntrance: 2200,
    sectionTransition: 800,
    backgroundLoop: 14000,
    floatingLoop: 5000,
    card3DInteraction: 420,
  },
  stagger: {
    fast: 0.055,
    standard: 0.085,
    relaxed: 0.11,
  },
  easings: {
    easeOutExpo: [0.16, 1, 0.3, 1] as const,
    easeInOutCubic: [0.65, 0, 0.35, 1] as const,
    springControlled: { type: 'spring' as const, stiffness: 320, damping: 28, mass: 0.85 },
    springGentle: { type: 'spring' as const, stiffness: 200, damping: 24, mass: 1 },
  },
  responsive: {
    mobileMax: 767,
    tabletMax: 1023,
    particleCountDesktop: 90,
    particleCountTablet: 45,
    particleCountMobile: 0,
  },
} as const;
