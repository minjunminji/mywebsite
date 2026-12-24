'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import PlayPauseGlyph from '@/components/PlayPauseGlyph';
import ProjectVideo from '@/components/story/ProjectVideo';
import { HOBBIES, type Hobby, type HobbyVideo } from '@/components/story/storyData';
import { STORY_NAV_ID } from '@/components/story/StoryNav';
import { INK, INK_SOFT } from '@/theme';
import { FOLD_ROUNDS, clamp, warmBrain } from './brain';
import { createBrainScene, type BrainScene } from './brainScene';
import BrainExplainer from './BrainExplainer';
import { DRAG_TO, EXPLAIN_LINK, EXPLAIN_STEPS, dragOnReaching } from './explain';
import { LAYOUTS, RULE_LEAD } from './layouts';
import SketchFrame from './SketchFrame';
import { SPOTS } from './spots';

/*
 * PlaySection — the last stop: hobbies as spots on a brain made of dots.
 *
 * The brain bursts in on every arrival. Hovering a spot opens its icon and
 * draws a line to its name; clicking spins the brain round to it, moves it
 * aside, and the same line becomes the rule under the hobby's title. Each hobby
 * is laid out its own way (layouts.ts). A link in the corner takes the brain
 * apart to show how it works (explain.ts). The brain itself is brainScene.ts;
 * this holds the words, photos and input.
 */

const FONT = 'var(--font-alte-haas-grotesk), Arial, sans-serif';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const VIDEOS = HOBBIES.flatMap(({ video }) => video ?? []);
const SPOT_LIST = HOBBIES.map((hobby) => ({
  ...SPOTS[hobby.key],
  name: hobby.key,
  pose: LAYOUTS[hobby.key].brain,
}));
/** The rule's overhang past the title's far side, and its shortest length. */
const RULE_TAIL = 24;
const RULE_MIN = 170;
/** The words wait for the brain to have mostly turned. */
const RISE_START_MS = 380;
const RISE_STEP_MS = 80;
/** The link to how it works waits for the brain to have arrived. */
const LINK_DELAY_MS = 1900;
/** How long the dots stay perfect circles before they turn hand-drawn. */
const PERFECT_MS = 1500;
/** Scrolling this many px does the same as dragging all the way. */
const SCROLL_FULL_PX = 1500;

/** Media fills the column, but is never taller than `maxHeight` vh. */
const mediaWidth = ({ width, height }: { width: number; height: number }, maxHeight: number) =>
  `min(100%, ${((maxHeight * width) / height).toFixed(1)}vh)`;

/** Where an element sits in the section, leaving out transforms: the title is
 *  still rising when it's measured. */
function offsetIn(section: HTMLElement, el: HTMLElement) {
  let x = 0;
  let y = 0;
  for (let node: Element | null = el; node instanceof HTMLElement && node !== section; node = node.offsetParent) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return { x, y };
}

const rise = (step: number): CSSProperties => ({ animationDelay: `${RISE_START_MS + step * RISE_STEP_MS}ms` });

type Props = {
  /** True while the play stop is on screen (drives the entrance). */
  shown: boolean;
  /** True while it's on screen and nothing covers it (drives input). */
  active: boolean;
};

export default function PlaySection({ shown, active }: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const dotsRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const spotRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sceneRef = useRef<BrainScene | null>(null);

  const [open, setOpen] = useState<number | null>(null);
  // Outlives `open`, so the words stay put while they fade out. Each opening
  // gets its own number, so the same hobby rises in again when it's reopened.
  const [panel, setPanel] = useState<{ hobby: Hobby; opening: number } | null>(null);

  // The step of the explanation that's showing, if any.
  const [step, setStep] = useState<number | null>(null);
  // What's dragged in the first two steps: how far the pieces have come
  // together, and how many rounds the folds have grown for.
  const [together, setTogether] = useState(1);
  const [growth, setGrowth] = useState(FOLD_ROUNDS);
  // Whether the points have landed on the grid, in the step about that.
  const [landed, setLanded] = useState(false);
  const [handDrawn, setHandDrawn] = useState(true);
  const [ready, setReady] = useState(false);
  const [arrived, setArrived] = useState(false);
  const linkRef = useRef<HTMLButtonElement>(null);
  /** Set on closing the explanation, to focus the link once it's back. */
  const refocusLink = useRef(false);

  const goToStep = (next: number) => {
    if (next === step) return;
    setStep(next);
    // Starting out takes the brain to pieces.
    setTogether(dragOnReaching('blob', next, step === null ? 0 : together));
    setGrowth(dragOnReaching('folds', next, growth));
    setLanded(step !== null && next < step); // still landed when coming back to it
    // Perfect circles until the step about them. With no motion to show the
    // change, that step starts on the hand-drawn ones.
    const last = EXPLAIN_STEPS[next].key === 'wobble';
    setHandDrawn(last && window.matchMedia(REDUCED_MOTION_QUERY).matches);
  };
  const stopExplaining = () => {
    setStep(null);
    setTogether(1);
    setGrowth(FOLD_ROUNDS);
    setHandDrawn(true);
    refocusLink.current = true;
  };

  const show = (index: number) => {
    if (index === open) return;
    setOpen(index);
    setPanel((prev) => ({ hobby: HOBBIES[index], opening: (prev?.opening ?? 0) + 1 }));
  };
  /** Back to the whole brain, keeping keyboard focus on the spot it came from. */
  const goBack = () => {
    if (open !== null) spotRefs.current[open]?.focus({ preventScroll: true });
    setOpen(null);
  };

  useEffect(() => {
    const section = sectionRef.current;
    const dots = dotsRef.current;
    const canvas = canvasRef.current;
    const label = labelRef.current;
    const buttons = spotRefs.current.filter((el): el is HTMLButtonElement => el !== null);
    if (!section || !dots || !canvas || !label || buttons.length !== SPOT_LIST.length) return undefined;
    const reducedMq = window.matchMedia(REDUCED_MOTION_QUERY);
    const scene = createBrainScene({
      canvas,
      dots,
      label,
      buttons,
      spots: SPOT_LIST,
      reducedMotion: () => reducedMq.matches,
      onBackdrop: () => setOpen(null),
    });
    if (!scene) return undefined;
    sceneRef.current = scene;
    const stopWarming = warmBrain(() => setReady(true));
    reducedMq.addEventListener('change', scene.invalidate);
    const measure = () => scene.resize(section.clientWidth, section.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(section);
    window.addEventListener('resize', measure);
    return () => {
      stopWarming();
      reducedMq.removeEventListener('change', scene.invalidate);
      window.removeEventListener('resize', measure);
      ro.disconnect();
      scene.destroy();
      sceneRef.current = null;
    };
  }, []);

  // Every arrival plays the entrance again, with nothing open.
  useEffect(() => {
    if (!shown || !ready) return;
    setOpen(null);
    setPanel(null);
    setStep(null);
    setTogether(1);
    setGrowth(FOLD_ROUNDS);
    setHandDrawn(true);
    setArrived(false);
    sceneRef.current?.reveal();
    const id = window.setTimeout(() => setArrived(true), LINK_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [shown, ready]);

  // Rest while something covers the page. It keeps moving as the stop fades out.
  useEffect(() => {
    if (!ready) return;
    const scene = sceneRef.current;
    if (shown) {
      scene?.setRunning(active);
      return;
    }
    // Long return journeys keep the transparent section mounted past the fade.
    const id = window.setTimeout(() => scene?.setRunning(false), 400);
    return () => window.clearTimeout(id);
  }, [shown, active, ready]);

  useEffect(() => {
    sceneRef.current?.open(open);
  }, [open]);

  useEffect(() => {
    sceneRef.current?.explain(step === null ? null : EXPLAIN_STEPS[step].view);
    if (step === null && refocusLink.current) linkRef.current?.focus({ preventScroll: true });
    refocusLink.current = false;
  }, [step]);
  const view = step === null ? null : EXPLAIN_STEPS[step].view;
  const look = !view || (view.look === 'points' && landed) ? 'dots' : view.look;
  useEffect(() => {
    sceneRef.current?.setLook(look);
  }, [look]);
  useEffect(() => {
    sceneRef.current?.setTogether(together);
  }, [together]);
  useEffect(() => {
    sceneRef.current?.setGrowth(growth);
  }, [growth]);
  useEffect(() => {
    sceneRef.current?.setHandDrawn(handDrawn);
  }, [handDrawn]);

  useEffect(() => {
    if (step === null || EXPLAIN_STEPS[step].key !== 'wobble') return undefined;
    const id = window.setTimeout(() => setHandDrawn(true), PERFECT_MS);
    return () => window.clearTimeout(id);
  }, [step]);

  // Tell the scene where the title's rule goes, and to keep off the nav, which
  // the bigger brains reach behind.
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section || !panel) return undefined;
    const measure = () => {
      const title = titleRef.current;
      if (!title) return;
      const { x, y } = offsetIn(section, title);
      const length = Math.max(title.offsetWidth + RULE_TAIL, RULE_MIN);
      const right = x + title.offsetWidth;
      const fromLeft = LAYOUTS[panel.hobby.key].lineFrom === 'left';
      sceneRef.current?.setRule({
        x0: fromLeft ? x - RULE_LEAD : right + RULE_LEAD,
        x1: fromLeft ? x + length : right - length,
        y: y + title.offsetHeight,
      });
      const nav = document.getElementById(STORY_NAV_ID)?.getBoundingClientRect();
      const page = section.getBoundingClientRect();
      sceneRef.current?.setClearing(
        nav
          ? {
              left: nav.left - page.left,
              top: nav.top - page.top,
              right: nav.right - page.left,
              bottom: nav.bottom - page.top,
            }
          : null,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(section);
    if (titleRef.current) ro.observe(titleRef.current);
    return () => ro.disconnect();
  }, [panel]);

  useEffect(() => {
    if (!active || open === null) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      spotRefs.current[open]?.focus({ preventScroll: true });
      setOpen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, open]);

  useEffect(() => {
    if (!active || step === null) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') return stopExplaining();
      if (e.target instanceof HTMLInputElement) return; // its arrows grow the folds
      const next = step + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0);
      if (EXPLAIN_STEPS[next]) goToStep(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Fetch the photos and posters while the brain is still arriving. The videos
  // start buffering then too, from the hidden elements below.
  useEffect(() => {
    if (!shown) return;
    for (const { photo, video } of HOBBIES) {
      const src = photo?.src ?? video?.poster;
      if (src) new Image().src = src;
    }
  }, [shown]);

  /** Sets what's dragged in the step that's showing. */
  const drag = (change: (value: number) => number) => {
    const key = step === null ? undefined : EXPLAIN_STEPS[step].key;
    if (key === 'blob') setTogether(change);
    if (key === 'folds') setGrowth(change);
  };

  const isOpen = open !== null;
  const explaining = step !== null;
  const canGoBack = isOpen || explaining;
  const linkShown = arrived && !canGoBack;

  return (
    <section
      ref={sectionRef}
      aria-label="play"
      onWheel={(e) => {
        const full = step === null ? undefined : DRAG_TO[EXPLAIN_STEPS[step].key]?.full;
        if (!full) return;
        const by = (e.deltaY * (e.deltaMode === 1 ? 16 : 1) * full) / SCROLL_FULL_PX;
        drag((value) => clamp(value + by, 0, full));
      }}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', fontFamily: FONT, color: INK }}
    >
      <canvas
        ref={dotsRef}
        aria-hidden
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      />
      <canvas
        ref={canvasRef}
        aria-hidden
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'grab', touchAction: 'none' }}
      />

      {/* The scene sizes and moves these to ride on their spots. The dots
          already react to the pointer, so the cursor doesn't wrap them too. */}
      {HOBBIES.map((hobby, i) => (
        <button
          key={hobby.key}
          ref={(el) => {
            spotRefs.current[i] = el;
          }}
          type="button"
          data-cursor-skip
          aria-label={hobby.key}
          aria-expanded={open === i}
          onClick={() => show(i)}
          onPointerEnter={() => sceneRef.current?.hover(i)}
          onPointerLeave={() => sceneRef.current?.unhover(i)}
          onFocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) sceneRef.current?.hover(i);
          }}
          onBlur={() => sceneRef.current?.unhover(i)}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            padding: 0,
            border: 'none',
            borderRadius: '50%',
            background: 'transparent',
            cursor: 'pointer',
            visibility: 'hidden',
            zIndex: 1,
          }}
        />
      ))}

      <div
        ref={labelRef}
        aria-hidden
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          fontSize: '1.5rem',
          fontWeight: 700,
          lineHeight: 1,
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
          opacity: 0,
          transition: 'opacity 160ms ease',
          zIndex: 2,
        }}
      />

      <div
        aria-live="polite"
        style={{
          position: 'absolute',
          inset: 0,
          opacity: isOpen ? 1 : 0,
          visibility: isOpen ? 'visible' : 'hidden',
          transition: isOpen ? 'none' : 'opacity 160ms ease, visibility 0s 160ms',
          pointerEvents: 'none',
          zIndex: 2,
        }}
      >
        {panel ? (
          <HobbyPanel
            key={panel.opening}
            hobby={panel.hobby}
            playing={active && isOpen}
            titleRef={titleRef}
          />
        ) : null}
      </div>

      {shown ? VIDEOS.map(({ src }) => <video key={src} src={src} preload="auto" muted aria-hidden hidden />) : null}

      <BrainExplainer
        step={step}
        landed={landed}
        onLand={setLanded}
        dragged={{ blob: together, folds: growth }}
        onStep={goToStep}
        onDrag={(value) => drag(() => value)}
        onDone={stopExplaining}
      />

      <button
        ref={linkRef}
        type="button"
        className="inline-trigger"
        onClick={() => goToStep(0)}
        style={{
          position: 'absolute',
          left: '1.8rem',
          bottom: '1.7rem',
          fontSize: '1rem',
          lineHeight: 1,
          opacity: linkShown ? 1 : 0,
          visibility: linkShown ? 'visible' : 'hidden',
          transition: `opacity 260ms ease, visibility 0s ${linkShown ? 0 : 260}ms, text-decoration-color 160ms ease`,
          zIndex: 2,
        }}
      >
        {EXPLAIN_LINK}
      </button>

      <button
        type="button"
        onClick={explaining ? stopExplaining : goBack}
        data-cursor-pad="-2"
        aria-label="back to the brain"
        style={{
          position: 'absolute',
          left: '1.5rem',
          bottom: '1.5rem',
          padding: '0.2rem 0.3rem',
          border: 'none',
          background: 'transparent',
          color: 'inherit',
          font: 'inherit',
          fontSize: '1rem',
          lineHeight: 1,
          cursor: 'pointer',
          opacity: canGoBack ? 1 : 0,
          visibility: canGoBack ? 'visible' : 'hidden',
          transition: `opacity 200ms ease, visibility 0s ${canGoBack ? 0 : 200}ms`,
          zIndex: 2,
        }}
      >
        ←
      </button>
    </section>
  );
}

type PanelProps = {
  hobby: Hobby;
  /** False while it's closed or covered, so its video stops. */
  playing: boolean;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
};

/** One hobby's words, and its photo or video. Keyed by opening, so it rises in afresh each time. */
function HobbyPanel({ hobby, playing, titleRef }: PanelProps) {
  const { photo, video } = hobby;
  const layout = LAYOUTS[hobby.key];
  const title = (
    <h2
      ref={titleRef}
      className="play-rise"
      style={{
        margin: 0,
        width: 'max-content',
        paddingBottom: '0.75rem',
        fontSize: 'clamp(2rem, 3.2vw, 3rem)',
        fontWeight: 700,
        lineHeight: 1,
        letterSpacing: '-0.01em',
        ...(layout.title && { position: 'absolute', ...layout.title }),
        ...rise(0),
      }}
    >
      {hobby.key}
    </h2>
  );
  const column = (
    <div style={{ position: 'absolute', display: 'flex', flexDirection: 'column', ...layout.column }}>
      {layout.title ? null : title}
      <p
        className="play-rise"
        style={{
          margin: layout.title ? 0 : '1.4rem 0 0',
          fontSize: 'clamp(1rem, 1.35vw, 1.25rem)',
          lineHeight: 1.5,
          textWrap: 'pretty',
          pointerEvents: 'auto',
          ...rise(1),
        }}
      >
        {hobby.body.map((run, i) => {
          if (run.href) {
            return (
              <a
                key={i}
                href={run.href}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: 'inherit',
                  fontWeight: 700,
                  textDecoration: 'underline',
                  textDecorationThickness: '1.5px',
                  textUnderlineOffset: '0.2em',
                }}
              >
                {run.text}
              </a>
            );
          }
          return run.strong ? <strong key={i}>{run.text}</strong> : <span key={i}>{run.text}</span>;
        })}
      </p>
      {photo ? (
        <figure
          className="play-rise"
          style={{
            margin: '1.6rem 0 0',
            width: mediaWidth(photo, layout.mediaHeight),
            pointerEvents: 'auto',
            ...rise(2),
          }}
        >
          <SketchFrame active={playing} width={photo.width} height={photo.height}>
            <img
              src={photo.src}
              alt={photo.alt}
              draggable={false}
              style={{ display: 'block', width: '100%', height: '100%', userSelect: 'none' }}
            />
          </SketchFrame>
          <figcaption style={{ marginTop: '0.75rem', fontSize: '0.9rem', lineHeight: 1.4, color: INK_SOFT }}>
            {photo.caption}
          </figcaption>
        </figure>
      ) : null}
      {video ? <HobbyClip video={video} playing={playing} maxHeight={layout.mediaHeight} /> : null}
    </div>
  );
  return (
    <>
      {layout.title ? title : null}
      {column}
    </>
  );
}

/** A hobby's video. Clicking it plays or pauses. It loops muted until the visitor
 *  asks for sound, by the speaker or the slider. Reduced motion: it starts paused. */
function HobbyClip({ video, playing, maxHeight }: { video: HobbyVideo; playing: boolean; maxHeight: number }) {
  const [paused, setPaused] = useState(() => window.matchMedia(REDUCED_MOTION_QUERY).matches);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const toggleSound = () => {
    // Dragged to nothing, there'd be nothing to hear: come back at full.
    if (muted && volume === 0) setVolume(1);
    setMuted(!muted);
  };
  const slide = (next: number) => {
    setVolume(next);
    setMuted(next === 0);
  };
  return (
    <div
      className="play-rise"
      style={{ margin: '1.6rem 0 0', width: mediaWidth(video, maxHeight), pointerEvents: 'auto', ...rise(2) }}
    >
      <SketchFrame active={playing} width={video.width} height={video.height}>
        <ProjectVideo
          active={playing && !paused}
          src={video.src}
          poster={video.poster}
          aria-label={video.label}
          muted={muted}
          volume={volume}
          loop
          playsInline
          style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
        />
        {/* Covers the whole video. Its mark shows on hover, and while paused. */}
        <button
          type="button"
          className="clip-toggle"
          data-cursor-skip
          data-paused={paused || undefined}
          aria-label={paused ? 'play' : 'pause'}
          onClick={() => setPaused(!paused)}
        >
          <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true">
            <PlayPauseGlyph playing={!paused} />
          </svg>
        </button>
      </SketchFrame>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.55rem' }}>
        <button
          type="button"
          onClick={toggleSound}
          data-cursor-pad="0"
          aria-label={muted ? 'unmute' : 'mute'}
          style={{
            display: 'flex',
            padding: '0.2rem',
            marginLeft: '-0.2rem',
            border: 'none',
            background: 'transparent',
            color: 'inherit',
            cursor: 'pointer',
          }}
        >
          <SpeakerIcon level={muted ? 0 : volume} />
        </button>
        <input
          type="range"
          className="ex-range"
          aria-label="volume"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          onChange={(e) => slide(Number(e.target.value))}
          style={{ width: '6.5rem', margin: 0 }}
        />
      </div>
    </div>
  );
}

/** A speaker with a cross when silent, one wave when quiet and two when loud. */
function SpeakerIcon({ level }: { level: number }) {
  const waves = level > 0.5 ? 'M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.2a8.2 8.2 0 0 1 0 11.6' : 'M15.5 9a4.2 4.2 0 0 1 0 6';
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M11 5L6.5 9H3v6h3.5L11 19z" />
      <path d={level === 0 ? 'M16 9.5l5 5M21 9.5l-5 5' : waves} />
    </svg>
  );
}
