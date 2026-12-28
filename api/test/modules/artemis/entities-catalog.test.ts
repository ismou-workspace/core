import { createSilentLogger } from '@ismou-workspace/server-kit';
import { describe, expect, it } from 'vitest';
import { createTypeTools } from '../../../src/modules/artemis/chat/type-tools';
import { createEntityCatalogService } from '../../../src/modules/artemis/entities/entity-catalog';
import { EVENT_TOOLS_TYPE } from '../../support/artemis/fake-entity-core';

const provider = {
  id: 'calendar',
  name: 'Calendar',
  url: 'http://localhost:4700/calendar',
  iconUrl: 'http://localhost:4700/calendar/icon.svg',
  operations: ['list', 'read'],
  consented: true,
  external: false,
};

describe('what lists tell of a provider', () => {
  it('leaves an unwritable one out of the tools, for that account alone', async () => {
    const catalog = createEntityCatalogService({
      entities: {
        types: async () => [EVENT_TOOLS_TYPE],
        providers: async () => [{ type: EVENT_TOOLS_TYPE.id, provider }],
      },
      implementedTools: () => [
        { type: EVENT_TOOLS_TYPE.id, providerId: 'calendar', tools: ['cancel'] },
      ],
      logger: createSilentLogger(),
    });
    const toolsOf = async (accountId: string) => {
      const known = await catalog.current(accountId, { accountId });
      return known === 'unavailable'
        ? []
        : createTypeTools(known, ['calendar.event:write']).map(({ name }) => name);
    };
    expect(await toolsOf('ada')).toEqual(['calendar_cancel']);
    catalog.learn('ada', EVENT_TOOLS_TYPE.id, [
      { ...provider, available: true, active: true, writable: false },
    ]);
    expect(await toolsOf('ada')).toEqual([]);
    expect(await toolsOf('grace')).toEqual(['calendar_cancel']);
  });
});
