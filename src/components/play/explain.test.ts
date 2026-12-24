import { describe, expect, it } from 'vitest';
import { FOLD_ROUNDS, getBrain, type Cloud } from './brain';
import { EXPLAIN_STEPS, dragOnReaching } from './explain';
import { brainUnit } from './layouts';
import { createPieces } from './pieces';
import { SWAY_PITCH, SWAY_YAW_OPEN } from './spots';

/** Where the words start (see BrainExplainer.tsx). */
const WORDS_LEFT = 0.61;
const PAGES = [
  [1024, 640],
  [1024, 768],
  [1440, 800],
  [1920, 950],
  [2560, 1300],
] as const;

describe('explaining the brain', () => {
  it('tells visitors how to switch from the points view to the dots', () => {
    const { text, view } = EXPLAIN_STEPS.find(({ key }) => key === 'dots')!;
    expect(view.look).toBe('points');
    expect(text).toContain('switch between points and dots');
  });

  it('states the number of rounds the folds really take', () => {
    const { text } = EXPLAIN_STEPS.find(({ key }) => key === 'folds')!;
    expect(text).toContain(`${FOLD_ROUNDS} times`);
  });

  it('keeps the brain on the page and off the words, however it sways or turns', () => {
    const brain = getBrain();
    const { cloud, assemble } = createPieces(brain);
    assemble(0);
    for (const { key, view } of EXPLAIN_STEPS) {
      const { pose, turning } = view;
      const shape: Cloud = key === 'blob' ? cloud : brain;
      const yaws = turning
        ? Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2)
        : [pose.yaw - SWAY_YAW_OPEN, pose.yaw + SWAY_YAW_OPEN];
      let wide = 0;
      let tall = 0;
      for (const yaw of yaws) {
        for (const pitch of [pose.pitch - SWAY_PITCH, pose.pitch + SWAY_PITCH]) {
          for (let i = 0; i < shape.count; i += 11) {
            const z = -Math.sin(yaw) * shape.x[i] + Math.cos(yaw) * shape.z[i];
            wide = Math.max(wide, Math.abs(Math.cos(yaw) * shape.x[i] + Math.sin(yaw) * shape.z[i]));
            tall = Math.max(tall, Math.abs(Math.cos(pitch) * shape.y[i] - Math.sin(pitch) * z + 0.06));
          }
        }
      }
      for (const [w, h] of PAGES) {
        const size = brainUnit(w, h) * pose.scale;
        const where = `${key} at ${w}x${h}`;
        expect(w * pose.x + size * wide, where).toBeLessThan(w * WORDS_LEFT);
        expect(w * pose.x - size * wide, where).toBeGreaterThan(0);
        expect(h * pose.y - size * tall, where).toBeGreaterThan(0);
        expect(h * pose.y + size * tall, where).toBeLessThan(h);
      }
    }
  });
});

describe('dragOnReaching', () => {
  it('starts the folds from noise going forward, and keeps them grown coming back', () => {
    const forward = dragOnReaching('folds', 1, dragOnReaching('folds', 0, FOLD_ROUNDS));
    expect(forward).toBe(0);
    const past = dragOnReaching('folds', 2, forward);
    expect(past).toBe(FOLD_ROUNDS);
    expect(dragOnReaching('folds', 1, past)).toBe(FOLD_ROUNDS);
  });

  it('puts the pieces together for anyone who skips ahead', () => {
    expect(dragOnReaching('blob', 1, 0.2)).toBe(1);
  });
});
