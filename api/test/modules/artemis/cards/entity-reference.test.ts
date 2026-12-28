import { ThingRefSchema } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { thingRefOf } from '../../../../src/modules/artemis/cards/entity-reference';

const EVENT = { type: 'calendar.event', providerId: 'calendar', ownerId: 'ada', id: 'evt-1' };

describe('the ref of a thing', () => {
  it('is the same every time, and tells things apart', () => {
    expect(thingRefOf({ ...EVENT })).toBe(thingRefOf(EVENT));
    expect(ThingRefSchema.safeParse(thingRefOf(EVENT)).success).toBe(true);
    const others = [
      { ...EVENT, id: 'evt-2' },
      { ...EVENT, ownerId: 'grace' },
      { ...EVENT, providerId: 'google' },
    ];
    expect(new Set([EVENT, ...others].map(thingRefOf)).size).toBe(4);
  });
});
