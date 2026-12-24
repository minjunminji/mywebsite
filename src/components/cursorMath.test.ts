import { describe, expect, it } from 'vitest';
import {
  SPRING_FRAME_MS,
  shouldReleasePinnedTarget,
  stepSpring,
  stepSpringDt,
  wrapScaleForTarget,
  type Spring,
  isInside,
  sliderHandle,
} from './cursorMath';

describe('stepSpring', () => {
  it('moves toward the target on the first step from rest, staying finite', () => {
    const s: Spring = { value: 0, velocity: 0 };
    stepSpring(s, 100, 0.2, 0.76);
    expect(s.value).toBeGreaterThan(0); // moved toward 100
    expect(s.value).toBeLessThan(100); // but not past it on step one
    expect(Number.isFinite(s.value)).toBe(true);
    expect(Number.isFinite(s.velocity)).toBe(true);
  });

  it('converges to (approximately) the target with velocity decaying to ~0', () => {
    const s: Spring = { value: 0, velocity: 0 };
    for (let i = 0; i < 500; i += 1) stepSpring(s, 100, 0.2, 0.76);
    expect(s.value).toBeCloseTo(100, 3);
    expect(Math.abs(s.velocity)).toBeLessThan(1e-3);
  });

  it('also converges when the target is below the starting value', () => {
    const s: Spring = { value: 50, velocity: 0 };
    for (let i = 0; i < 500; i += 1) stepSpring(s, -20, 0.45, 0.76);
    expect(s.value).toBeCloseTo(-20, 3);
    expect(Math.abs(s.velocity)).toBeLessThan(1e-3);
  });
});

describe('stepSpringDt', () => {
  it('matches stepSpring exactly for one 60Hz frame', () => {
    const a: Spring = { value: 0, velocity: 0 };
    const b: Spring = { value: 0, velocity: 0 };
    stepSpring(a, 100, 0.09, 0.5);
    stepSpringDt(b, 100, 0.09, 0.5, SPRING_FRAME_MS);
    expect(b.value).toBeCloseTo(a.value, 10);
    expect(b.velocity).toBeCloseTo(a.velocity, 10);
  });

  it.each([
    ['overdamped engage', 0.09, 0.5],
    ['bouncy press', 0.35, 0.55],
  ])('lands on the 60Hz trajectory at 120Hz and 144Hz (%s)', (_, k, d) => {
    const at60: Spring = { value: 0, velocity: 0 };
    const at120: Spring = { value: 0, velocity: 0 };
    const at144: Spring = { value: 0, velocity: 0 };
    // 100ms of animation.
    for (let i = 0; i < 6; i += 1) stepSpringDt(at60, 100, k, d, SPRING_FRAME_MS);
    for (let i = 0; i < 12; i += 1) stepSpringDt(at120, 100, k, d, SPRING_FRAME_MS / 2);
    for (let i = 0; i < 15; i += 1) stepSpringDt(at144, 100, k, d, 100 / 15);
    expect(at120.value).toBeCloseTo(at60.value, 6);
    expect(at144.value).toBeCloseTo(at60.value, 6);
    expect(at144.velocity).toBeCloseTo(at60.velocity, 6);
  });

  it('catches up on a dropped frame instead of slowing down', () => {
    const steady: Spring = { value: 0, velocity: 0 };
    const dropped: Spring = { value: 0, velocity: 0 };
    stepSpringDt(steady, 100, 0.09, 0.5, SPRING_FRAME_MS);
    stepSpringDt(steady, 100, 0.09, 0.5, SPRING_FRAME_MS);
    stepSpringDt(dropped, 100, 0.09, 0.5, SPRING_FRAME_MS * 2);
    expect(dropped.value).toBeCloseTo(steady.value, 10);
  });

  it('clamps a long stall so the spring does not leap past the target', () => {
    const s: Spring = { value: 0, velocity: 0 };
    stepSpringDt(s, 100, 0.35, 0.55, 5000);
    expect(s.value).toBeLessThan(100);
    expect(Number.isFinite(s.value)).toBe(true);
  });
});

describe('pinned cursor target', () => {
  it('releases a connected trigger when a takeover makes it inert', () => {
    expect(
      shouldReleasePinnedTarget({ connected: true, inert: true, pointerInside: true }),
    ).toBe(true);
  });

  it('releases when an animated target moves away from a stationary pointer', () => {
    expect(
      shouldReleasePinnedTarget({ connected: true, inert: false, pointerInside: false }),
    ).toBe(true);
  });
});

describe('wrapScaleForTarget', () => {
  it('gives large targets the full wrap', () => {
    expect(wrapScaleForTarget(200, 48, 48, 0.25)).toBe(1);
    expect(wrapScaleForTarget(300, 120, 48, 0.25)).toBe(1);
  });

  it('scales small targets down by their shorter side', () => {
    expect(wrapScaleForTarget(24, 24, 48, 0.25)).toBeCloseTo(0.5);
    expect(wrapScaleForTarget(100, 12, 48, 0.25)).toBeCloseTo(0.25);
  });

  it('floors at minScale for tiny or degenerate rects', () => {
    expect(wrapScaleForTarget(4, 4, 48, 0.25)).toBe(0.25);
    expect(wrapScaleForTarget(0, 0, 48, 0.25)).toBe(0.25);
  });
});

describe('sliderHandle', () => {
  const track = { left: 100, top: 50, width: 212, height: 30 };

  it('stays within the track at both ends', () => {
    expect(sliderHandle(track, 0, 14, 0, 12).left).toBe(100);
    expect(sliderHandle(track, 0, 14, 14, 12).left).toBe(300);
  });

  it('is centred on the track, partway along for a value in between', () => {
    expect(sliderHandle(track, 0, 14, 7, 12)).toEqual({ left: 200, top: 59, width: 12, height: 12 });
  });

  it('copes with a slider that has nowhere to go', () => {
    expect(sliderHandle(track, 3, 3, 3, 12).left).toBe(100);
  });
});

describe('isInside', () => {
  const box = { left: 10, top: 10, width: 12, height: 12 };

  it('reaches a little past the box when given slack', () => {
    expect(isInside(box, 25, 16)).toBe(false);
    expect(isInside(box, 25, 16, 6)).toBe(true);
    expect(isInside(box, 60, 16, 6)).toBe(false);
  });
});
