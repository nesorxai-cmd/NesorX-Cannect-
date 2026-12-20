import { ANIMATION_CONFIG, type AnimationLoopMode } from './animationConfig';

export interface BackgroundLayerConfig {
  loopMode: AnimationLoopMode;
  durationMs: number;
  pausedWhenOffscreen: boolean;
}

export const BACKGROUND_PRESETS: Record<'aurora' | 'grid' | 'spotlight', BackgroundLayerConfig> = {
  aurora: {
    loopMode: 'ping-pong',
    durationMs: ANIMATION_CONFIG.timings.backgroundLoop,
    pausedWhenOffscreen: true,
  },
  grid: {
    loopMode: 'seamless',
    durationMs: 18000,
    pausedWhenOffscreen: true,
  },
  spotlight: {
    loopMode: 'hover-controlled',
    durationMs: 280,
    pausedWhenOffscreen: true,
  },
};
