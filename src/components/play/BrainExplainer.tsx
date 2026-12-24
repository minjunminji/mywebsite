'use client';

import { useEffect, useRef, useState } from 'react';
import { DRAG_TO, EXPLAIN_SOURCE, EXPLAIN_STEPS, type StepKey } from './explain';

/*
 * BrainExplainer — the words and controls beside the brain while it's taken
 * apart. The words for every step sit in the same place, so the controls under
 * them stay put from one step to the next.
 */

type Props = {
  /** The step showing, or null while the brain is whole. */
  step: number | null;
  /** How far the steps with something to drag have been dragged. */
  dragged: Partial<Record<StepKey, number>>;
  /** Whether the dots step shows dots yet, or still the points. */
  landed: boolean;
  onLand: (landed: boolean) => void;
  onStep: (step: number) => void;
  /** Drags the step that's showing. */
  onDrag: (value: number) => void;
  onDone: () => void;
};

export default function BrainExplainer({ step, dragged, landed, onLand, onStep, onDrag, onDone }: Props) {
  const nextRef = useRef<HTMLButtonElement>(null);
  const open = step !== null;
  // Outlives `step`, so the words stay put while they fade out.
  const [showing, setShowing] = useState(0);
  if (step !== null && step !== showing) setShowing(step);
  const last = showing === EXPLAIN_STEPS.length - 1;

  // The link that opened this has gone, so take focus on from it.
  useEffect(() => {
    if (open) nextRef.current?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div
      style={{
        position: 'absolute',
        left: '61%',
        top: 0,
        width: 'min(32%, 29rem)',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        opacity: open ? 1 : 0,
        visibility: open ? 'visible' : 'hidden',
        transition: open ? 'none' : 'opacity 160ms ease, visibility 0s 160ms',
        pointerEvents: 'none',
        zIndex: 2,
      }}
    >
      <div
        aria-live="polite"
        style={{ display: 'grid', alignItems: 'end', fontSize: 'clamp(1.1rem, 1.5vw, 1.4rem)', lineHeight: 1.5 }}
      >
        {EXPLAIN_STEPS.map(({ key, text }, i) => {
          const on = i === showing;
          const drag = DRAG_TO[key];
          const value = dragged[key] ?? 0;
          return (
            <div
              key={key}
              className={on && open ? 'play-rise' : undefined}
              style={{
                gridArea: '1 / 1',
                visibility: on ? undefined : 'hidden',
                pointerEvents: on ? 'auto' : 'none',
                animationDelay: '140ms',
              }}
            >
              {key === 'dots' ? <PointsOrDots landed={landed} onLand={onLand} /> : null}
              <p style={{ margin: 0, textWrap: 'pretty' }}>{text}</p>
              {drag ? (
                <input
                  type="range"
                  className="ex-range"
                  aria-label={drag.label}
                  aria-valuetext={`${Math.round((value / drag.full) * 100)}%`}
                  min={0}
                  max={drag.full}
                  step={drag.full / 200}
                  value={value}
                  onChange={(e) => onDrag(Number(e.target.value))}
                  style={{ display: 'block', width: '100%', margin: '0.9rem 0 0' }}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '1.4rem',
          marginTop: '1.8rem',
          fontSize: '1rem',
          lineHeight: 1,
          pointerEvents: 'auto',
        }}
      >
        <div role="group" aria-label="steps" style={{ display: 'flex', marginLeft: '-0.4rem' }}>
          {EXPLAIN_STEPS.map(({ key }, i) => (
            <button
              key={key}
              type="button"
              className="step-dot"
              data-cursor-pad="-6"
              aria-label={`step ${i + 1} of ${EXPLAIN_STEPS.length}`}
              aria-current={i === showing ? 'step' : undefined}
              onClick={() => onStep(i)}
            />
          ))}
        </div>
        <button
          ref={nextRef}
          type="button"
          className="inline-trigger"
          onClick={() => (last ? onDone() : onStep(showing + 1))}
        >
          {last ? 'done' : 'next →'}
        </button>
        <a
          href={EXPLAIN_SOURCE}
          target="_blank"
          rel="noopener noreferrer"
          className="ex-link"
          style={{ marginLeft: 'auto', visibility: last ? undefined : 'hidden' }}
        >
          source on github →
        </a>
      </div>
    </div>
  );
}

/** "points / dots", with the one that's showing in bold. */
function PointsOrDots({ landed, onLand }: Pick<Props, 'landed' | 'onLand'>) {
  const option = (label: string, value: boolean) => (
    <button
      type="button"
      className="ex-toggle"
      aria-pressed={landed === value}
      onClick={() => onLand(value)}
      style={{ display: 'grid' }}
    >
      {/* Always as wide as it is in bold, so nothing shifts when it's picked. */}
      <span aria-hidden style={{ gridArea: '1 / 1', fontWeight: 700, visibility: 'hidden' }}>
        {label}
      </span>
      <span style={{ gridArea: '1 / 1', fontWeight: landed === value ? 700 : 400 }}>{label}</span>
    </button>
  );
  return (
    <div role="group" aria-label="show the brain as" style={{ display: 'flex', gap: '0.4em', marginBottom: '0.7em' }}>
      {option('points', false)}
      <span aria-hidden>/</span>
      {option('dots', true)}
    </div>
  );
}
