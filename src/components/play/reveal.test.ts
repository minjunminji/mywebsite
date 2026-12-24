import { describe, expect, it } from 'vitest';
import { ARCS_IN, BIRTH, HOLD, LEAN_OUT, SMASH, arcPose, arcSwell } from './reveal';

describe('arcPose', () => {
  it('holds still while the arcs swell in', () => {
    expect(arcPose(0)).toEqual({ spread: 1, height: 1, hit: 0 });
    expect(arcPose(ARCS_IN)).toEqual({ spread: 1, height: 1, hit: 0 });
  });

  it('leans out a little before the smash', () => {
    const { spread, hit } = arcPose(ARCS_IN + LEAN_OUT);
    expect(spread).toBeCloseTo(1.09);
    expect(hit).toBeCloseTo(0);
  });

  it('closes sideways before it closes top to bottom', () => {
    const { spread, height } = arcPose(ARCS_IN + LEAN_OUT + SMASH * 0.85);
    expect(spread).toBeLessThan(height);
  });

  it('has met in one point by the birth, which follows at once', () => {
    const { spread, height } = arcPose(BIRTH);
    expect(spread).toBeCloseTo(0);
    expect(height).toBeCloseTo(0);
    expect(HOLD).toBeLessThan(0.05);
  });
});

describe('arcSwell', () => {
  it('starts at the middle, and is full to the tips by the end', () => {
    expect(arcSwell(0.1, 0)).toBeGreaterThan(arcSwell(0.1, 1));
    expect(arcSwell(ARCS_IN, 0)).toBe(1);
    expect(arcSwell(ARCS_IN, 1)).toBeCloseTo(1);
  });
});
