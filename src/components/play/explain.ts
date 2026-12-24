// "how does the brain work?": the brain taken apart and put back together in
// four steps, on the page itself. This holds the words, and what the brain does
// during each one; brainScene.ts does the drawing.

import { FOLD_ROUNDS } from './brain';
import type { BrainPose } from './layouts';
import { BASE_PITCH, BASE_YAW } from './spots';

export const EXPLAIN_LINK = 'how does the brain work?';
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
    text: "first of all, there's no 3d model here, it's all just math. every one of these squashed spheres is one formula, and another formula melts the big ones together wherever they touch. drag to put it together!",
    view: { pose: { ...beside(-0.8, 0.2), scale: 0.8 }, wrinkled: false, look: 'solid', turning: false, lens: null },
  },
  {
    key: 'folds',
    text: "the wrinkles are probably the most important part, since without them it's kind of just a potato. every point on the surface starts as a random number. then it tries to match its close neighbours and be different from the ones a bit further out. do that 14 times and you get brain folds. drag to grow them!",
    view: { pose: beside(), wrinkled: true, look: 'solid', turning: false, lens: null },
  },
  {
    key: 'dots',
    text: "now you have to get it onto the page. cover the whole brain in 125,000 tiny points, then split the page into little squares, and every point on the front of the brain lands in whichever square it's over. points facing the light are bright, and points down in a wrinkle are dark. the brighter a square is on average, the bigger its dot. the squares never move, only the points behind them do.",
    view: { pose: beside(), wrinkled: true, look: 'points', turning: true, lens: 'squares' },
  },
  {
    key: 'wobble',
    text: "the last thing is the dots themselves. perfect circles looked way too clean, so every dot is a little bit off, and they get redrawn 8 times a second. that's what gets you the hand-drawn look.",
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
