import { defineEntityType } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createCardService } from '../../../../src/modules/artemis/cards/card.service';
import { thingRefOf } from '../../../../src/modules/artemis/cards/entity-reference';
import type { Thing } from '../../../../src/modules/artemis/cards/thing-ref.repository';
import { EntityCallError } from '../../../../src/modules/artemis/entities/entity.gateway';
import { createFakeEntityCore, EVENT_TYPE } from '../../../support/artemis/fake-entity-core';

const VIEWED = defineEntityType({
  id: EVENT_TYPE.id,
  version: 1,
  parent: null,
  titleFields: ['title'],
  data: z.object({ title: z.string(), start: z.string(), end: z.string(), zone: z.string() }),
  permissions: { read: null, share: 'read' },
  operations: { list: 'read', read: 'read' },
  view: {
    shape: 'event',
    title: { field: 'title' },
    start: { field: 'start' },
    end: { field: 'end' },
    timeZone: { field: 'zone' },
  },
  messages: EVENT_TYPE.messages,
});

function setup(read?: () => Promise<never>) {
  const core = createFakeEntityCore();
  core.state.types = [VIEWED];
  const event = core.add(VIEWED, 'calendar', 'ada', 'evt-1', {
    title: 'Dentist',
    start: '2026-10-20T09:00:00+02:00',
    end: '2026-10-20T10:00:00+02:00',
    zone: 'Europe/Paris',
  });
  event.url = 'http://localhost:4700/calendar/events/evt-1';
  const kept = new Map<string, Thing>();
  const service = createCardService({
    refs: {
      save: (accountId, thing) => {
        const ref = thingRefOf(thing.entity);
        kept.set(`${accountId}:${ref}`, thing);
        return ref;
      },
      find: (accountId, ref) => kept.get(`${accountId}:${ref}`),
      deleteByAccount: () => kept.clear(),
    },
    entities: {
      read: read ?? (async () => ({ entity: event, provider: {} as never })),
    },
    catalog: {
      current: async () => ({
        types: core.state.types,
        providers: core.state.providers,
        implemented: [],
      }),
    },
    preferences: { of: () => ({ locale: 'en' }) },
    timeoutMs: 20,
  });
  const ref = service.forAnswer('ada').ref(event);
  const read1 = async (occurrence: string | null = null) =>
    (await service.read('ada', [{ ref, occurrence }]))[0];
  return { service, ref, event, read: read1 };
}

const failing = (status: number) => async (): Promise<never> => {
  throw new EntityCallError(status, 'No.');
};

describe('the card of a thing', () => {
  it('is drawn by its type’s view, with where it opens', async () => {
    const { read } = setup();
    expect(await read()).toMatchObject({
      state: 'here',
      providerName: 'Calendar',
      url: 'http://localhost:4700/calendar/events/evt-1',
      card: { shape: 'event', title: 'Dentist', typeLabel: 'Event' },
    });
  });

  it('is nothing to another account', async () => {
    const { service, ref } = setup();
    expect(await service.read('grace', [{ ref, occurrence: null }])).toEqual([]);
    expect(await service.forAnswer('grace').cardOf({ ref, occurrence: null })).toBeUndefined();
  });

  it.each([
    [404, 'gone'],
    [403, 'no-access'],
    [502, 'unreachable'],
  ])('says nothing of a thing that answers %i: %s', async (status, state) => {
    const { read } = setup(failing(status));
    expect(await read()).toMatchObject({ state, url: null, card: { title: '' } });
  });

  it('is unreachable when its app takes too long', async () => {
    const { read } = setup(() => new Promise<never>(() => {}));
    expect(await read()).toMatchObject({ state: 'unreachable' });
  });

  it('shows one occurrence, as long as the series’ on the zone’s clock', async () => {
    const { read } = setup();
    // The clocks go back on 25 October 2026: nine o'clock is then UTC+1.
    const card = await read('2026-10-27T09:00:00+01:00');
    expect(card).toMatchObject({
      card: { start: '2026-10-27T09:00:00+01:00', end: '2026-10-27T09:00:00.000Z' },
      url: 'http://localhost:4700/calendar/events/evt-1?start=2026-10-27T09%3A00%3A00%2B01%3A00',
    });
  });
});
