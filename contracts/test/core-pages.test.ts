import { describe, expect, it } from 'vitest';
import { CORE_PAGE_PATHS } from '../src/core-pages.ts';

describe('the core’s pages', () => {
  it('have one address each', () => {
    const paths = Object.values(CORE_PAGE_PATHS);
    expect(new Set(paths).size).toBe(paths.length);
  });
});
