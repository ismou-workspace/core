import { describe, expect, it } from 'vitest';
import { CardsInputSchema, ThingRefSchema } from '../src/index.ts';

describe('refs', () => {
  it('are `t` and ten hexadecimal characters', () => {
    expect(ThingRefSchema.safeParse('t3f9a2c1b7e').success).toBe(true);
    for (const ref of ['3f9a2c1b7e', 't3F9A2C1B7E', 't3f9a', 't3f9a2c1b7ez']) {
      expect(ThingRefSchema.safeParse(ref).success).toBe(false);
    }
  });

  it('are asked for 50 at most, each with the occurrence meant', () => {
    const card = { ref: 't3f9a2c1b7e', occurrence: '2026-12-07T10:00:00+01:00' };
    expect(CardsInputSchema.safeParse({ cards: [card] }).success).toBe(true);
    expect(CardsInputSchema.safeParse({ cards: [] }).success).toBe(false);
    expect(CardsInputSchema.safeParse({ cards: Array(51).fill(card) }).success).toBe(false);
  });
});
