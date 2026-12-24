// How each hobby's page is arranged once it's open: where the brain goes and
// how it's turned, and where the title, words and media sit around it.

import type { CSSProperties } from 'react';
import type { HobbyKey } from '@/components/story/storyData';

/** The rule under a title runs past it by this much on the side the line arrives. */
export const RULE_LEAD = 16;

/** One brain unit (about half its length) in px, at rest. */
export const brainUnit = (width: number, height: number) => Math.min(width * 0.25, height * 0.44);

export type BrainPose = {
  /** Its middle, as shares of the page. Near or past 0 and 1, the edge crops it. */
  x: number;
  y: number;
  /** Its size, next to the resting brain. */
  scale: number;
  /** How far the spot is turned right of facing the visitor (radians). */
  yaw: number;
  /** How far the top is tipped toward the visitor; more puts the spot lower. */
  pitch: number;
};

export type HobbyLayout = {
  brain: BrainPose;
  /** The side of the title its line comes in from. */
  lineFrom: 'left' | 'right';
  /** Where the title sits. Without it, it heads the column. */
  title?: CSSProperties;
  /** Where the words and the media under them sit. */
  column: CSSProperties;
  /** The tallest the media gets, in vh. */
  mediaHeight: number;
};

export const LAYOUTS: Record<HobbyKey, HobbyLayout> = {
  // Rising from the bottom edge, with everything above it.
  piano: {
    brain: { x: 0.52, y: 1.14, scale: 1.35, yaw: -0.47, pitch: -0.2 },
    lineFrom: 'right',
    title: { right: `calc(75.3% + ${RULE_LEAD}px)`, bottom: '66.4%' },
    column: { left: '35%', top: 'max(13%, 5rem)', width: 'min(42%, 44rem)' },
    mediaHeight: 30,
  },
  // Huge in the top left corner, title below, the rest down the right.
  cooking: {
    brain: { x: 0.2, y: 0.16, scale: 1.4, yaw: -0.2, pitch: 0.35 },
    lineFrom: 'left',
    title: { left: `calc(16% + ${RULE_LEAD}px)`, bottom: '25%' },
    column: { left: '59.4%', top: 0, width: 'min(35%, 35rem)', height: '100%', justifyContent: 'center' },
    mediaHeight: 48,
  },
  // Small and whole in the bottom right, title above, the rest on the left.
  soccer: {
    brain: { x: 0.79, y: 0.68, scale: 0.82, yaw: -0.48, pitch: 0.05 },
    lineFrom: 'right',
    title: { right: `calc(33% + ${RULE_LEAD}px)`, bottom: '79.5%' },
    column: { left: '7%', top: 0, width: 'min(36%, 35rem)', height: '100%', justifyContent: 'center' },
    mediaHeight: 44,
  },
  // On the left, with everything in one column beside it.
  valorant: {
    brain: { x: 0.265, y: 0.5, scale: 1.12, yaw: 0.42, pitch: 0 },
    lineFrom: 'left',
    column: { left: '54%', top: 0, width: 'min(40%, 35rem)', height: '100%', justifyContent: 'center' },
    mediaHeight: 44,
  },
  // Half off the right edge, with the title under the photo.
  music: {
    brain: { x: 0.98, y: 0.51, scale: 1.15, yaw: -0.75, pitch: 0.55 },
    lineFrom: 'right',
    title: { right: `calc(45% + ${RULE_LEAD}px)`, bottom: '20%' },
    column: { left: '5.6%', top: 'max(13%, 5rem)', width: 'min(48%, 44rem)' },
    mediaHeight: 42,
  },
};
