// "how i made this brain": the brain taken apart and put back together in
// four steps, on the page itself. This holds the words, and what the brain does
// during each one; brainScene.ts does the drawing.

import { FOLD_ROUNDS } from './brain';
import type { BrainPose } from './layouts';
import { BASE_PITCH, BASE_YAW } from './spots';

export const EXPLAIN_LINK = 'how i made this brain';
export const EXPLAIN_SOURCE = 'https://github.com/minjunminji/mywebsite/blob/main/src/components/play/brain.ts';

/** What's seen up close through the lens: points landing in the grid's squares, or just the dots. */
export type Lens = 'squares' | 'dots';

/** The brain as a smooth solid model, as the points covering it, or as dots on the grid. */
export type Look = 'solid' | 'points' | 'dots';

export type StepView = {
  pose: BrainPose;
  /** Whether it has folds yet, or is still a smooth blob. */
  wrinkled: boolean;
  /** What it's drawn as. The dots step opens on this, and can be switched to dots. */
  look: Look;
  /** Whether it keeps turning, rather than swaying. */
  turning: boolean;
  lens: Lens | null;
};

export type StepKey = 'blob' | 'folds' | 'dots' | 'wobble';
export type ExplainStep = { key: StepKey; text: string; view: StepView };

/** Beside the words, turned `yaw` and tipped `pitch`. */
const beside = (yaw = BASE_YAW, pitch = BASE_PITCH): BrainPose => ({ x: 0.31, y: 0.51, scale: 1.05, yaw, pitch });

export const EXPLAIN_STEPS: readonly ExplainStep[] = [
  {
    key: 'blob',
    text: "i built this brain entirely with math. it starts with a handful of squashed spheres, which i can blend together wherever they touch. drag the slider to put them together!",
    view: { pose: { ...beside(-0.8, 0.2), scale: 0.8 }, wrinkled: false, look: 'solid', turning: false, lens: null },
  },
  {
    key: 'folds',
    text: "without the wrinkles, it's kind of just a potato. to grow them, i start with a surface covered in random little bumps. each bump tries to become more like its immediate neighbours and less like the ones a little further away. repeat that 14 times and you get brain folds. try it!",
    view: { pose: beside(), wrinkled: true, look: 'solid', turning: false, lens: null },
  },
  {
    key: 'dots',
    text: "here's the fun part. the brain rotates, but the dots stay in place. imagine watching the brain turn behind a sheet of graph paper. each square gets one dot. the more light hitting the brain behind that square, the bigger the dot gets. switch between points and dots and watch what happens up close!",
    view: { pose: beside(), wrinkled: true, look: 'points', turning: true, lens: 'squares' },
  },
  {
    key: 'wobble',
    text: "perfect circles looked a little too clean for a hand-drawn website. so i made each dot slightly wonky and redraw it 8 times a second. look closely and you'll see them wiggle.",
    view: { pose: beside(), wrinkled: true, look: 'dots', turning: false, lens: 'dots' },
  },
];

/** The steps with something to drag, and how far it goes. */
export const DRAG_TO: Partial<Record<StepKey, { full: number; label: string }>> = {
  blob: { full: 1, label: 'put the pieces together' },
  folds: { full: FOLD_ROUNDS, label: 'grow the folds' },
};

/** How far the drag of step `key` is on reaching step `next`: nowhere before its
 *  own step, all the way after it, and on it, however it was left. */
export function dragOnReaching(key: StepKey, next: number, value: number) {
  const own = EXPLAIN_STEPS.findIndex((step) => step.key === key);
  return next < own ? 0 : next > own ? (DRAG_TO[key]?.full ?? 0) : value;
}
