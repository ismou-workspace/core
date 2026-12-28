import { describe, expect, it } from 'vitest';
import { ChoicesBlockSchema, VISUAL_LANGUAGES } from '../src/index.ts';

describe('choices', () => {
  it('are up to three short replies', () => {
    expect(VISUAL_LANGUAGES.choices).toBe('choices');
    expect(ChoicesBlockSchema.safeParse({ choices: ['Tonight', 'Tomorrow'] }).success).toBe(true);
    for (const choices of [[], ['a', 'b', 'c', 'd'], ['x'.repeat(41)], ['  ']]) {
      expect(ChoicesBlockSchema.safeParse({ choices }).success).toBe(false);
    }
  });
});
