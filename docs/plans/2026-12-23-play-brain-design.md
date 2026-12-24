# Play Brain — Design

**Date:** 2026-12-23
**Status:** Implemented

**Prototype:** `docs/plans/2026-12-23-brain-prototype.html` (open it from a repo
checkout). It is the approved throwaway for the look and the motion.

## Intent

Everything else on the site is about work. This is the one stop about the
person: a brain made of dots, with a spot for each hobby.

## Decided with Ryan

- **Last stop, after experience**, called "play" in the nav.
- **Everything is made of small, slightly wrong circles on a grid.** The grid
  never moves; the brain turns behind it and the dots swell and shrink.
- **Entrance:** two arcs fade in, lean out briefly, smash into a singularity,
  and the brain is born out of it. The collision should feel instant.
- **Hover** opens the spot's icon and draws a line to its name. No ripple. With
  a hobby open, the other spots still open their icons, but without the name.
- **Click** spins the brain and moves it aside, with the words and photo around
  it. The photo just fades in; dots don't turn into it.
- **No toys.** Each hobby has its own layout: four from Ryan's sketches, and
  valorant keeps the first one (brain left, everything else right).
- **Captions** in Alte Haas, slightly grey.
- The prototype's slider settings are kept as they were.

## Approaches

- **Port the prototype's 2D canvas (chosen).** Keeps the approved look exactly.
- **Rewrite in WebGL.** Faster on weak machines, but more work and a risk to the
  look. Worth it only if this turns out slow somewhere.

## Builder's calls

- The entrance plays on every arrival.
- The brain is built in small slices after the intro, so arriving doesn't wait.
- All five spots sit where the sway never hides them (there's a test).
- Names are bold in the text so it can be skimmed. Photos use the project
  media's pencil outline.
- Drag turns the brain. Escape, the back button or a click beside a spot closes
  a hobby.
- Reduced motion: no entrance, sway, spin or boil.
- Mobile keeps showing the tldr page; this is desktop only.
- Valorant has a `video` instead of a photo. It loops muted, with a
  speaker button and volume slider. Clicking it plays or pauses. It's a 720p H.264 file with the index up front, and each clip was
  levelled to -18 LUFS on its own, since they varied by 15 dB. It buffers on
  arrival, and `next.config.mjs` lets browsers cache it for a day.

## Code

- `story/storyData.ts`: the stop, nav entry and `HOBBIES` (words and photos).
- `play/brain.ts`: the shape and folds. `play/reveal.ts`: entrance timing.
  `play/spots.ts`: where hobbies sit, and their icons. `play/layouts.ts`: how
  each open hobby is arranged. All pure, with tests.
- `play/brainScene.ts`: draws it all and handles dragging.
- `play/PlaySection.tsx`, `play/SketchFrame.tsx`: words, photos, video and input.
