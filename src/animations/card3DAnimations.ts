export interface Card3DPose {
  rotateX: number;
  rotateY: number;
  flipped: boolean;
  nfcActive: boolean;
}

export const INITIAL_CARD_3D_POSE: Card3DPose = {
  rotateX: 0.08,
  rotateY: -0.22,
  flipped: false,
  nfcActive: false,
};

export function clampCardTilt(value: number, maxRad = 0.55): number {
  return Math.max(-maxRad, Math.min(maxRad, value));
}
