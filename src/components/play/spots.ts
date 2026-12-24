// Where each hobby sits on the brain, and the icon its dots open into.

import type { HobbyKey } from '@/components/story/storyData';
import { smoothstep, type SurfacePoint, type Vec3 } from './brain';

/** How the brain is turned at rest, and how far it sways either way (radians). */
export const BASE_YAW = -1.2;
export const BASE_PITCH = 0.17;
export const SWAY_YAW = 0.42;
export const SWAY_PITCH = 0.06;
/** It sways less beside an open hobby. */
export const SWAY_YAW_OPEN = 0.08;

/** How much of a spot can be seen at a given turn: 0 round the side, 1 in full view. */
export function spotVisibility(p: SurfacePoint, yaw: number, pitch: number) {
  const toward = Math.sin(pitch) * p[4] + Math.cos(pitch) * (-Math.sin(yaw) * p[3] + Math.cos(yaw) * p[5]);
  return smoothstep(0.05, 0.35, toward);
}

/** Where a spot lands at a given turn, in brain units right of and above the middle. */
export function spotPosition(p: SurfacePoint, yaw: number, pitch: number): [number, number] {
  const z = -Math.sin(yaw) * p[0] + Math.cos(yaw) * p[2];
  return [Math.cos(yaw) * p[0] + Math.sin(yaw) * p[2], Math.cos(pitch) * p[1] - Math.sin(pitch) * z];
}

/** The turn that points a spot straight at the visitor. */
export const facingYaw = (p: SurfacePoint) => Math.atan2(-p[3], p[5]);

/** Between dot centres on the page's grid, px. */
export const SPACING = 8;
/** Icons are this many dots across and down, in a patch this many px in radius. */
export const ICON_SIZE = 11;
export const ICON_RADIUS = SPACING * 7.5;

export type Spot = {
  /** A point near the surface (see brain.ts for the axes). All sit on the side
   *  facing the visitor, so none turns out of reach as the brain sways. */
  at: Vec3;
  icon: readonly string[];
};

export const SPOTS: Record<HobbyKey, Spot> = {
  piano: {
    at: [0.42, 0.42, 0.62],
    icon: [
      '##...#...##',
      '##...#...##',
      '##...#...##',
      '##...#...##',
      '##...#...##',
      '##...#...##',
      '###.###.###',
      '###.###.###',
      '###.###.###',
      '###.###.###',
      '###.###.###',
    ],
  },
  cooking: {
    at: [0.72, -0.34, 0.3],
    icon: [
      '...#...#...',
      '..#...#....',
      '...#...#...',
      '...........',
      '###########',
      '.#########.',
      '.#########.',
      '.#########.',
      '.#########.',
      '..#######..',
      '...........',
    ],
  },
  soccer: {
    at: [0.42, 0.5, -0.38],
    icon: [
      '...#####...',
      '.##.....##.',
      '.#...#...#.',
      '#...###...#',
      '#..#####..#',
      '#..#####..#',
      '#...###...#',
      '#.........#',
      '.#.#...#.#.',
      '.##.....##.',
      '...#####...',
    ],
  },
  valorant: {
    at: [0.63, 0.04, -0.58],
    icon: [
      '.....#.....',
      '.....#.....',
      '.....#.....',
      '...........',
      '...........',
      '###..#..###',
      '...........',
      '...........',
      '.....#.....',
      '.....#.....',
      '.....#.....',
    ],
  },
  music: {
    at: [0.74, 0.14, 0.1],
    icon: [
      '....#######',
      '....#######',
      '....#.....#',
      '....#.....#',
      '....#.....#',
      '....#.....#',
      '....#.....#',
      '.####..####',
      '#####.#####',
      '#####.#####',
      '.###...###.',
    ],
  },
};
