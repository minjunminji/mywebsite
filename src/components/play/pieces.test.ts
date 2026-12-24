import { describe, expect, it } from 'vitest';
import { MAIN, foldLift, getBrain } from './brain';
import { createPieces, pieceCount } from './pieces';

describe('the pieces', () => {
  const brain = getBrain();
  const { cloud, assemble } = createPieces(brain);

  it('start as a true squashed sphere', () => {
    assemble(0);
    for (let i = 0; i < brain.cortex; i += 13) {
      const [a, b, c] = MAIN.reach;
      const out = Math.hypot(cloud.x[i] / a, (cloud.y[i] - MAIN.at[1]) / b, cloud.z[i] / c);
      expect(out).toBeCloseTo(1, 4);
    }
  });

  it('melt into the brain exactly, folds aside', () => {
    assemble(1);
    for (let i = 0; i < brain.count; i += 13) {
      const lift = i < brain.cortex ? foldLift(brain.fold[i], 1) : 0;
      expect(cloud.x[i]).toBeCloseTo(brain.x[i] + brain.nx[i] * lift, 5);
      expect(cloud.y[i]).toBeCloseTo(brain.y[i] + brain.ny[i] * lift, 5);
      expect(cloud.z[i]).toBeCloseTo(brain.z[i] + brain.nz[i] * lift, 5);
    }
  });

  it('keep real numbers and unit normals all the way', () => {
    for (const together of [0, 0.3, 0.6, 0.8, 1]) {
      assemble(together);
      for (let i = 0; i < pieceCount(brain); i += 17) {
        expect(Number.isFinite(cloud.x[i] + cloud.y[i] + cloud.z[i])).toBe(true);
        expect(Math.hypot(cloud.nx[i], cloud.ny[i], cloud.nz[i])).toBeCloseTo(1, 3);
      }
    }
  });
});
