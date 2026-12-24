import { beforeAll, describe, expect, it } from 'vitest';
import { HOBBIES } from '../story/storyData';
import { getBrain, surfaceToward, type Brain } from './brain';
import { BASE_PITCH, BASE_YAW, ICON_SIZE, SPOTS, SWAY_PITCH, SWAY_YAW, spotVisibility } from './spots';

describe('brain', () => {
  let brain: Brain;
  beforeAll(() => {
    brain = getBrain();
  });

  it('is fully built, with real numbers and unit normals', () => {
    for (let i = 0; i < brain.count; i += 7) {
      expect(Number.isFinite(brain.x[i] + brain.y[i] + brain.z[i])).toBe(true);
      expect(Math.hypot(brain.nx[i], brain.ny[i], brain.nz[i])).toBeCloseTo(1, 3);
    }
  });

  it('has folds, with ridges wider than grooves', () => {
    let grooves = 0;
    for (const f of brain.fold) {
      if (f < 0.5) grooves++;
    }
    const share = grooves / brain.count;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.5);
  });

  it('is longer front to back than it is wide or tall', () => {
    const span = (a: Float32Array) => a.reduce((m, v) => Math.max(m, v), -9) - a.reduce((m, v) => Math.min(m, v), 9);
    expect(span(brain.z)).toBeGreaterThan(span(brain.x));
    expect(span(brain.z)).toBeGreaterThan(span(brain.y));
  });

  it('is only built once', () => {
    expect(getBrain()).toBe(brain);
  });
});

describe('spots', () => {
  it('keeps every hobby clickable through the whole sway', () => {
    for (const { key } of HOBBIES) {
      const p = surfaceToward(SPOTS[key].at);
      for (const yaw of [-SWAY_YAW, 0, SWAY_YAW]) {
        for (const pitch of [-SWAY_PITCH, SWAY_PITCH]) {
          expect(spotVisibility(p, BASE_YAW + yaw, BASE_PITCH + pitch), key).toBeGreaterThan(0.5);
        }
      }
    }
  });

  it('draws every icon on the same square of dots', () => {
    for (const [key, { icon }] of Object.entries(SPOTS)) {
      expect(icon.length, key).toBe(ICON_SIZE);
      for (const row of icon) expect(row, key).toMatch(new RegExp(`^[.#]{${ICON_SIZE}}$`));
    }
  });
});
