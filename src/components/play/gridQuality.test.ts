import { describe, expect, it } from 'vitest';
import { createGridQuality } from './gridQuality';
import { SPACING } from './spots';

describe('adaptive dot spacing', () => {
  it('ignores an occasional hitch or a suspended tab', () => {
    const quality = createGridQuality();
    for (let i = 0; i < 90; i++) {
      quality.sample(800);
      expect(quality.sample(i % 3 ? 16.7 : 34)).toBe(false);
    }
    expect(quality.spacing).toBe(SPACING);
  });

  it('switches once after sustained slow frames and retries full detail after a resize', () => {
    const quality = createGridQuality();
    for (let i = 0; i < 44; i++) expect(quality.sample(25)).toBe(false);
    expect(quality.sample(25)).toBe(true);
    expect(quality.spacing).toBe(10);
    for (let i = 0; i < 180; i++) expect(quality.sample(i < 90 ? 8 : 25)).toBe(false);
    expect(quality.spacing).toBe(10);
    quality.reset();
    expect(quality.spacing).toBe(SPACING);
  });
});
