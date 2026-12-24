import { describe, expect, it } from 'vitest';
import { HOBBIES } from '../story/storyData';
import { surfaceToward } from './brain';
import { limitSpacing } from './gridQuality';
import { LAYOUTS, brainUnit } from './layouts';
import { ICON_RADIUS, SPACING, SPOTS, SWAY_PITCH, SWAY_YAW_OPEN, facingYaw, spotPosition, spotVisibility } from './spots';

const PAGES = [
  [1024, 640],
  [1024, 768],
  [1366, 650],
  [1440, 800],
  [1920, 950],
  [2560, 1300],
] as const;

describe('hobby layouts', () => {
  it('are all different', () => {
    expect(new Set(HOBBIES.map(({ key }) => `${LAYOUTS[key].brain.x} ${LAYOUTS[key].brain.y}`)).size).toBe(HOBBIES.length);
  });

  it('keep the open spot in view and its whole icon on the page', () => {
    for (const { key } of HOBBIES) {
      const { brain } = LAYOUTS[key];
      const p = surfaceToward(SPOTS[key].at);
      for (const sy of [-SWAY_YAW_OPEN, SWAY_YAW_OPEN]) {
        for (const sp of [-SWAY_PITCH, SWAY_PITCH]) {
          const yaw = facingYaw(p) + brain.yaw + sy;
          const pitch = brain.pitch + sp;
          expect(spotVisibility(p, yaw, pitch), key).toBeGreaterThan(0.8);
          const [x, y] = spotPosition(p, yaw, pitch);
          for (const [w, h] of PAGES) {
            const unit = brainUnit(w, h);
            const size = unit * brain.scale;
            const radius = ICON_RADIUS * (limitSpacing(10, unit) / SPACING);
            const px = w * brain.x + size * x;
            const py = h * brain.y - size * (0.06 + y);
            const where = `${key} at ${w}x${h}`;
            expect(px, where).toBeGreaterThan(radius);
            expect(px, where).toBeLessThan(w - radius);
            expect(py, where).toBeGreaterThan(radius);
            expect(py, where).toBeLessThan(h - radius);
          }
        }
      }
    }
  });
});
