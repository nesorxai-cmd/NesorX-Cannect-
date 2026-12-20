export interface SwipeResult {
  direction: 'left' | 'right' | 'none';
  velocity: number;
}

export function evaluateHorizontalSwipe(
  deltaX: number,
  elapsedMs: number,
  thresholdPx = 42,
): SwipeResult {
  const velocity = elapsedMs > 0 ? deltaX / elapsedMs : 0;
  if (deltaX <= -thresholdPx || velocity < -0.45) {
    return { direction: 'left', velocity };
  }
  if (deltaX >= thresholdPx || velocity > 0.45) {
    return { direction: 'right', velocity };
  }
  return { direction: 'none', velocity };
}
