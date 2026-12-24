// The brain's entrance, as pure timing: two arcs swell in, lean out a touch,
// smash into one point, and the brain bursts out of it. All in seconds.

import { clamp, smoothstep } from './brain';

export const ARCS_IN = 0.6;
export const LEAN_OUT = 0.16;
export const SMASH = 0.2;
/** The point alone on the page: about one frame, so the hit feels instant. */
export const HOLD = 0.02;
export const BIRTH = ARCS_IN + LEAN_OUT + SMASH + HOLD;
/** How long after the birth the last debris is gone. */
export const DEBRIS_S = 1.3;

export type ArcPose = {
  /** How far apart the arcs are, 1 at rest, 0 when they've met. */
  spread: number;
  /** How tall they are, 1 at rest, 0 collapsed to a point. */
  height: number;
  /** 0..1 through the smash. */
  hit: number;
};

export function arcPose(t: number): ArcPose {
  const out = clamp((t - ARCS_IN) / LEAN_OUT);
  const hit = clamp((t - ARCS_IN - LEAN_OUT) / SMASH);
  const lean = 1 + 0.09 * (1 - (1 - out) ** 3);
  // Width closes before height: they meet as a line, then the line collapses.
  return { spread: lean * (1 - hit ** 3), height: 1 - hit ** 6, hit };
}

/** How swollen the arc's dots are at `u` (-1 tip, 0 middle, 1 tip): middle first. */
export const arcSwell = (t: number, u: number) => smoothstep(0, 1, (t / ARCS_IN) * 1.35 - Math.abs(u) * 0.35);
