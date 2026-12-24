# Brain Explainer — Design

**Date:** 2026-12-23
**Status:** Implemented

**Builds on:** `2026-12-23-play-brain-design.md`.

## Intent

People will wonder how the brain on the play page works. Show them in under a
minute, without another article like the ink reveal explainer: here the brain
itself is the explanation.

## Decided with Ryan

- **Take it apart on the page.** A "how does the brain work?" link in the bottom
  left corner. The brain slides over, turns into a smooth blob, and gets put
  back together in four steps: blob, folds, dots, wobble.
- **Rejected:** only a lens with a caption (skips the folds), and a mini article
  (too close to the ink reveal explainer).
- **The words sound like Ryan.** They're drafted from how he explained making
  beef bourguignon. They're about how the brain works, and don't say he wrote
  the code by hand.
- **Say how the blob is made and how it gets onto the dots.** Added after the
  first version skipped both. The perfect / hand-drawn toggle was removed then.
- **No dots until they're explained.** The first two steps show a smooth, solid
  model. The dots step covers it in points, which then land on the grid.
- No equations. It ends with a link to the source.

## Steps

| Step | On the page | To play with |
|---|---|---|
| blob | a solid model of the squashed spheres it's made from, apart | slider or scroll: slide them together and melt them |
| folds | noise that sharpens into wrinkles | slider or scroll: round 0 to 14 |
| dots | the solid model turns to points. As dots, they slide into the grid's squares, then a 6x lens shows them there | points / dots, in plain text above the words; the lens follows the pointer |
| wobble | the lens shows only the dots, turning hand-drawn | the lens follows the pointer |

## Builder's calls

- The folds are the real ones, saved after each round while the brain is built.
  The finished brain is identical to before.
- Dots are perfect circles until the last step, which turns them hand-drawn
  after 1.5 seconds.
- Next, the four dots, or the arrow keys change step. Escape, the back arrow or
  "done" puts the brain back, and the hobby spots return.
- Leaving a step early finishes whatever it has you drag.
- The spheres are the real ones from the brain's formulas. Their points are only
  made when someone opens the explanation.
- The brain turns slowly in the dots step, as the lens makes it look 6x faster.
- The controls stay in the same place from step to step.
- Reduced motion: no turning, easing or timed change. The last step starts on
  the hand-drawn dots.

## Code

- `play/explain.ts`: the words, and what the brain does at each step.
- `play/BrainExplainer.tsx`: the words and controls on the page.
- `play/brain.ts`: `rounds` and `foldsAt`, the folds partway through growing.
- `play/pieces.ts`: the spheres, and how they slide together and melt.
- `play/surface.ts`: shades the solid model. It averages the light of nearby
  points, as drawing the bare points looked patchy where they're packed tighter.
- `play/brainScene.ts`: `explain`, `setTogether`, `setGrowth`, `setHandDrawn` and
  the lens.
- Tests check that the numbers in the words match the code, and that the brain
  stays clear of the words.
