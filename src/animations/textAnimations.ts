import { ANIMATION_CONFIG } from './animationConfig';

export function splitWords(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

export function splitCharacters(text: string): string[] {
  return Array.from(text);
}

export function getTextRevealDelay(index: number, mode: 'word' | 'char' | 'line'): number {
  if (mode === 'char') return index * 0.022;
  if (mode === 'word') return index * ANIMATION_CONFIG.stagger.fast;
  return index * ANIMATION_CONFIG.stagger.relaxed;
}
