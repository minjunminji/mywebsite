'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { HOBBIES, type Hobby } from '@/components/story/storyData';
import { INK, INK_SOFT } from '@/theme';
import { createBrainScene, type BrainScene } from './brainScene';
import SketchPhoto from './SketchPhoto';
import { SPOTS } from './spots';

/*
 * PlaySection — the last stop: hobbies as spots on a brain made of dots.
 *
 * The brain bursts in on every arrival. Hovering a spot opens its icon and
 * draws a line to its name; clicking spins the brain round to it, slides it
 * left, and the same line becomes the rule under the hobby's title. The brain
 * itself is brainScene.ts; this holds the words, photos and input.
 */

const FONT = 'var(--font-alte-haas-grotesk), Arial, sans-serif';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const SPOT_LIST = HOBBIES.map((hobby) => ({ ...SPOTS[hobby.key], name: hobby.key }));
/** Where the words start, and the rule's overhang either side of the title. */
const PANEL_LEFT = '54%';
const RULE_LEAD = 16;
const RULE_TAIL = 24;
const RULE_MIN = 170;
/** The words wait for the brain to have mostly turned. */
const RISE_START_MS = 380;
const RISE_STEP_MS = 80;

const rise = (step: number): CSSProperties => ({ animationDelay: `${RISE_START_MS + step * RISE_STEP_MS}ms` });

type Props = {
  /** True while the play stop is on screen (drives the entrance). */
  shown: boolean;
  /** True while it's on screen and nothing covers it (drives input). */
  active: boolean;
};

export default function PlaySection({ shown, active }: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const spotRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sceneRef = useRef<BrainScene | null>(null);

  const [open, setOpen] = useState<number | null>(null);
  // Outlives `open`, so the words stay put while they fade out. Each opening
  // gets its own number, so the same hobby rises in again when it's reopened.
  const [panel, setPanel] = useState<{ hobby: Hobby; opening: number } | null>(null);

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
    const canvas = canvasRef.current;
    const label = labelRef.current;
    const buttons = spotRefs.current.filter((el): el is HTMLButtonElement => el !== null);
    if (!section || !canvas || !label || buttons.length !== SPOT_LIST.length) return undefined;
    const reducedMq = window.matchMedia(REDUCED_MOTION_QUERY);
    const scene = createBrainScene({
      canvas,
      label,
      buttons,
      spots: SPOT_LIST,
      reducedMotion: () => reducedMq.matches,
      onBackdrop: () => setOpen(null),
    });
    if (!scene) return undefined;
    sceneRef.current = scene;
    const measure = () => scene.resize(section.clientWidth, section.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(section);
    return () => {
      ro.disconnect();
      scene.destroy();
      sceneRef.current = null;
    };
  }, []);

  // Every arrival plays the entrance again, with nothing open.
  useEffect(() => {
    if (!shown) return;
    setOpen(null);
    setPanel(null);
    sceneRef.current?.reveal();
  }, [shown]);

  // Rest while something covers the page. It keeps moving as the stop fades out.
  useEffect(() => {
    if (shown) sceneRef.current?.setRunning(active);
  }, [shown, active]);

  useEffect(() => {
    sceneRef.current?.open(open);
  }, [open]);

  // Tell the scene where the title's rule goes. Offsets, not client rects: the
  // title is still rising when this runs.
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section || !panel) return undefined;
    const measure = () => {
      const box = panelRef.current;
      const title = titleRef.current;
      if (!box || !title) return;
      const column = box.offsetParent instanceof HTMLElement ? box.offsetParent.offsetLeft : 0;
      const x = column + box.offsetLeft + title.offsetLeft;
      sceneRef.current?.setRule({
        x0: x - RULE_LEAD,
        x1: x + Math.max(title.offsetWidth + RULE_TAIL, RULE_MIN),
        y: box.offsetTop + title.offsetTop + title.offsetHeight,
      });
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

  // Fetch the photos while the brain is still arriving.
  useEffect(() => {
    if (!shown) return;
    for (const { photo } of HOBBIES) if (photo) new Image().src = photo.src;
  }, [shown]);

  const isOpen = open !== null;

  return (
    <section
      ref={sectionRef}
      aria-label="play"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', fontFamily: FONT, color: INK }}
    >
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
          left: PANEL_LEFT,
          top: 0,
          width: 'min(40%, 35rem)',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          opacity: isOpen ? 1 : 0,
          visibility: isOpen ? 'visible' : 'hidden',
          transition: isOpen ? 'none' : 'opacity 160ms ease, visibility 0s 160ms',
          pointerEvents: 'none',
          zIndex: 2,
        }}
      >
        {panel ? <HobbyPanel key={panel.opening} hobby={panel.hobby} panelRef={panelRef} titleRef={titleRef} /> : null}
      </div>

      <button
        type="button"
        onClick={goBack}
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
          opacity: isOpen ? 1 : 0,
          visibility: isOpen ? 'visible' : 'hidden',
          transition: `opacity 200ms ease, visibility 0s ${isOpen ? 0 : 200}ms`,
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
  panelRef: React.RefObject<HTMLDivElement | null>;
  titleRef: React.RefObject<HTMLHeadingElement | null>;
};

/** One hobby's words and photo. Keyed by opening, so it rises in afresh each time. */
function HobbyPanel({ hobby, panelRef, titleRef }: PanelProps) {
  const { photo } = hobby;
  return (
    <div ref={panelRef} style={{ position: 'relative', width: '100%' }}>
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
          ...rise(0),
        }}
      >
        {hobby.key}
      </h2>
      <p
        className="play-rise"
        style={{
          margin: '1.4rem 0 0',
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
            // Never taller than this share of the page, whatever its shape.
            width: `min(100%, ${((44 * photo.width) / photo.height).toFixed(1)}vh)`,
            pointerEvents: 'auto',
            ...rise(2),
          }}
        >
          <SketchPhoto photo={photo} />
          <figcaption style={{ marginTop: '0.75rem', fontSize: '0.9rem', lineHeight: 1.4, color: INK_SOFT }}>
            {photo.caption}
          </figcaption>
        </figure>
      ) : null}
    </div>
  );
}
