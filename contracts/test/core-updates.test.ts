import { describe, expect, it } from 'vitest';
import { CoreReleaseSchema } from '../src/core-updates.ts';

describe('a release’s highlights', () => {
  const release = {
    version: '1.1.0',
    platform: '1.0.0',
    runtime: 1,
    bundle: { url: 'https://example.com/core.tar.gz', sha256: 'a'.repeat(64) },
  };

  it('are lines by language, a dozen at most', () => {
    const highlights = { en: ['One bar everywhere'] };
    expect(CoreReleaseSchema.parse({ ...release, highlights }).highlights).toEqual(highlights);
    expect(
      CoreReleaseSchema.safeParse({ ...release, highlights: { en: Array(13).fill('x') } }).success,
    ).toBe(false);
    expect(CoreReleaseSchema.safeParse({ ...release, highlights: { de: ['x'] } }).success).toBe(
      false,
    );
  });
});
