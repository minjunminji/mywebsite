import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  STOPS,
  SEGMENTS,
  EXPERIENCE,
  NAV,
  MOBILE_TLDR_SECTIONS,
  PROJECT_CONTENT,
  stopIndexById,
  isExperienceStop,
  isPlayStop,
  isSelfDrawnStop,
  HOBBIES,
  chunkSegments,
} from './storyData';
import { isRebaseState } from './rebaseScene';

describe('experience stop', () => {
  it('comes after the projects', () => {
    expect(stopIndexById('experience')).toBe(stopIndexById('mango') + 1);
  });

  it('has no loop or still (text only)', () => {
    const stop = STOPS[stopIndexById('experience')];
    expect(stop.loop).toBeUndefined();
    expect(stop.still).toBeUndefined();
    expect(stop.isExperience).toBe(true);
  });

  it('has an empty segment leading into it', () => {
    // SEGMENTS[i] connects STOPS[i] -> STOPS[i+1]; the leg into experience is empty.
    expect(SEGMENTS.length).toBe(STOPS.length - 1);
    expect(SEGMENTS[stopIndexById('experience') - 1]).toEqual([]);
  });

  it('isExperienceStop matches only the experience index', () => {
    STOPS.forEach((_, i) => {
      expect(isExperienceStop(i)).toBe(i === stopIndexById('experience'));
    });
  });
});

describe('play stop', () => {
  it('is the last stop and the last nav entry', () => {
    expect(stopIndexById('play')).toBe(STOPS.length - 1);
    expect(NAV[NAV.length - 1]).toEqual({ label: 'play', stopId: 'play' });
  });

  it('draws itself: no frames in or at rest', () => {
    const stop = STOPS[stopIndexById('play')];
    expect(stop.loop).toBeUndefined();
    expect(stop.still).toBeUndefined();
    expect(SEGMENTS[stopIndexById('play') - 1]).toEqual([]);
  });

  it('is told apart from experience, and both are self-drawn', () => {
    STOPS.forEach((stop, i) => {
      expect(isPlayStop(i)).toBe(stop.id === 'play');
      expect(isSelfDrawnStop(i)).toBe(stop.id === 'play' || stop.id === 'experience');
    });
  });

  it('gives every hobby some words, and every photo a file, alt text and caption', () => {
    expect(new Set(HOBBIES.map((hobby) => hobby.key)).size).toBe(HOBBIES.length);
    for (const { body, photo } of HOBBIES) {
      expect(body.map((run) => run.text).join('').trim()).not.toBe('');
      if (!photo) continue;
      expect(existsSync(`public${photo.src}`), photo.src).toBe(true);
      expect(photo.alt).toBeTruthy();
      expect(photo.caption).toBeTruthy();
    }
  });

  it('gives every hobby video a file, a poster and a label', () => {
    const videos = HOBBIES.flatMap(({ video }) => video ?? []);
    expect(videos.length).toBeGreaterThan(0);
    for (const { src, poster, label } of videos) {
      expect(existsSync(`public${src}`), src).toBe(true);
      expect(existsSync(`public${poster}`), poster).toBe(true);
      expect(label).toBeTruthy();
    }
  });
});

describe('experience content', () => {
  it('groups roles by the year they start, newest first', () => {
    expect(EXPERIENCE.map(({ year, roles }) => [year, roles.map((role) => role.key)])).toEqual([
      ['2027', ['tessera']],
      ['2026', ['superpilot', 'shopify', 'sailbot-lead']],
      ['2025', ['sailbot-developer', 'paladin']],
    ]);
  });

  it('gives every role a linked company and a title, and a description unless it is incoming', () => {
    for (const role of EXPERIENCE.flatMap(({ roles }) => roles)) {
      expect(role.company).toBeTruthy();
      expect(role.href, role.key).toMatch(/^https:\/\//);
      expect(role.title).toBeTruthy();
      if (!role.title.startsWith('incoming')) expect(role.description, role.key).toBeTruthy();
    }
  });
});

describe('nav', () => {
  it('leads with the name as the home entry', () => {
    expect(NAV[0]).toEqual({ label: 'ryan kim', stopId: 'landing' });
    expect(NAV.some((entry) => entry.label === 'home')).toBe(false);
  });
});

describe('mobile TLDR', () => {
  it('groups the portfolio into labeled prose sections', () => {
    expect(MOBILE_TLDR_SECTIONS.map((section) => section.label)).toEqual([
      'about',
      'now',
      'previously',
      'selected work',
      'outside work',
    ]);

    for (const section of MOBILE_TLDR_SECTIONS) {
      expect(section.body.map((segment) => segment.text).join('').trim()).not.toBe('');
    }

    const copyByLabel = Object.fromEntries(
      MOBILE_TLDR_SECTIONS.map((section) => [
        section.label,
        section.body.map((segment) => segment.text).join(''),
      ]),
    );
    expect(copyByLabel.about).toBe(
      'computer engineering student at ubc building things that live between engineering and design',
    );
    expect(copyByLabel.now).toBe('SWE intern at Superpilot Labs');
    expect(copyByLabel['selected work']).toMatch(/^built rebase/);
    expect(copyByLabel.previously).toBe(
      'SWE intern at shopify, worked on mobile development for the merchant admin app',
    );
  });

  it('links featured work directly from the selected-work paragraph', () => {
    const selectedWork = MOBILE_TLDR_SECTIONS.find(
      (section) => section.label === 'selected work',
    );

    expect(selectedWork?.body.filter((segment) => segment.href)).toEqual([
      { text: 'rebase', href: 'https://www.tryrebase.io/' },
      {
        text: 'mango',
        href: 'https://devpost.com/software/mango-full-body-gesture-control-for-any-game',
      },
    ]);
  });
});

describe('project chunks', () => {
  it('has exactly one shader explainer trigger, in "this website"', () => {
    const triggers = PROJECT_CONTENT.flatMap((project) =>
      project.chunks.flatMap((chunk) =>
        chunkSegments(chunk)
          .filter((segment) => segment.action === 'shaderExplainer')
          .map((segment) => ({ project: project.key, text: segment.text })),
      ),
    );
    expect(triggers).toEqual([{ project: 'thisWebsite', text: "here's how it works →" }]);
  });

  it('gives every chunk some text and every media a real size', () => {
    for (const project of PROJECT_CONTENT) {
      expect(project.chunks.length).toBeGreaterThan(0);
      for (const chunk of project.chunks) {
        expect(chunkSegments(chunk).map((segment) => segment.text).join('').trim()).not.toBe('');
        if (chunk.media) {
          expect(chunk.media.width).toBeGreaterThan(0);
          expect(chunk.media.height).toBeGreaterThan(0);
        }
      }
    }
  });

  it('shows these images and videos (rebase is mostly its live diagram)', () => {
    const sources = PROJECT_CONTENT.flatMap((project) =>
      project.chunks.flatMap((chunk) =>
        chunk.media && chunk.media.kind !== 'component' ? [chunk.media.src] : [],
      ),
    );
    expect(sources.sort()).toEqual(
      [
        '/animationtimelapse.mp4',
        '/oldwebsite.webp',
        '/rebase3.webp',
        '/mango.mp4',
        '/mango-hellohacks.webp',
      ].sort(),
    );
  });
  it('keeps rebase and mango to one short sentence per chunk', () => {
    const projects = PROJECT_CONTENT.filter((project) => project.key === 'rebase' || project.key === 'mango');
    for (const chunk of projects.flatMap((project) => project.chunks)) {
      const text = chunkSegments(chunk).map((segment) => segment.text).join('');
      expect(text.split(/\s+/).length, text).toBeLessThanOrEqual(18);
      expect(text.match(/[.!?](\s|$)/g)?.length ?? 0, text).toBeLessThanOrEqual(1);
    }
  });

  it('only asks the rebase diagram for states it has', () => {
    const states = PROJECT_CONTENT.flatMap((project) =>
      project.chunks.flatMap((chunk) =>
        chunk.media?.kind === 'component' && chunk.media.id === 'rebaseBlobs' ? [chunk.media.state] : [],
      ),
    );
    expect(states.length).toBeGreaterThan(0);
    for (const state of states) expect(isRebaseState(state), String(state)).toBe(true);
  });
});
