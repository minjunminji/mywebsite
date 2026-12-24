import { SPACING } from './spots';

// In the tightest layouts the open icon has about a quarter of a brain
// unit of clearance. Keep it inside the page as the grid gets coarser.
export function limitSpacing(spacing: number, brainSize: number) {
  return Math.max(SPACING, Math.min(spacing, brainSize / 30));
}

/** Keep a stable grid through isolated hitches. Change at most once until the
 *  viewport changes so quality doesn't oscillate near the threshold. */
export function createGridQuality() {
  let samples = 0;
  let slow = 0;
  let spacing = SPACING;
  return {
    get spacing() { return spacing; },
    reset() {
      spacing = SPACING;
      samples = slow = 0;
    },
    sample(ms: number) {
      if (spacing !== SPACING || ms <= 0 || ms > 100) return false;
      if (ms > 20) slow++;
      if (++samples < 45) return false;
      if (slow >= 30) spacing = 10;
      samples = slow = 0;
      return spacing !== SPACING;
    },
  };
}
