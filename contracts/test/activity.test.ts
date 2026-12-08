import { describe, expect, it } from 'vitest';
import {
  ActivityEventQuerySchema,
  activityLevelsFrom,
  formatActivityEventQuery,
} from '../src/activity.ts';

describe('activity levels', () => {
  it('are a minimum', () => {
    expect(activityLevelsFrom('info')).toEqual(['info', 'warn', 'error']);
    expect(activityLevelsFrom('warn')).toEqual(['warn', 'error']);
    expect(activityLevelsFrom('error')).toEqual(['error']);
  });
});

describe('activity event query', () => {
  it('round-trips through the query string', () => {
    const query = {
      level: 'warn',
      appId: 'core',
      from: '2026-12-01T00:00:00.000Z',
    } as const;
    const parsed = ActivityEventQuerySchema.parse(
      Object.fromEntries(new URLSearchParams(formatActivityEventQuery(query))),
    );
    expect(parsed).toEqual(query);
  });
});
