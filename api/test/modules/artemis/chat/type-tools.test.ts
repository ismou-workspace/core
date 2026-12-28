import { defineEntityType, type EntityTypeDefinition } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createTypeTools } from '../../../../src/modules/artemis/chat/type-tools';
import type { EntityCatalog } from '../../../../src/modules/artemis/entities/entity-catalog';
import { EVENT_TOOLS_TYPE, MAIL_TYPE } from '../../../support/artemis/fake-entity-core';

const ALL = ['calendar.event:write', 'mail.message:send', 'mail.message:write', 'zoo.animal:write'];

const provider = (id: string) => ({
  id,
  name: id,
  url: `http://localhost:4700/${id}`,
  iconUrl: `http://localhost:4700/${id}/icon.svg`,
  operations: ['list', 'read'],
  consented: true,
  external: false,
});

function catalogOf(types: EntityTypeDefinition[], providerIds = ['one']): EntityCatalog {
  return {
    types,
    providers: types.flatMap(({ id }) =>
      providerIds.map((each) => ({ type: id, provider: provider(each) })),
    ),
    implemented: types.flatMap((type) =>
      providerIds.map((each) => ({
        type: type.id,
        providerId: each,
        tools: Object.keys(type.tools),
      })),
    ),
  };
}

const namesOf = (catalog: EntityCatalog, granted = ALL) =>
  createTypeTools(catalog, granted).map(({ name }) => name);

/** A type with `count` tools, `act00`… */
const withTools = (id: string, count: number) =>
  defineEntityType({
    id,
    version: 1,
    parent: null,
    titleFields: ['name'],
    data: z.object({ name: z.string() }),
    permissions: { read: null, write: 'read', share: 'write' },
    operations: { list: 'read', read: 'read' },
    tools: Object.fromEntries(
      Array.from({ length: count }, (_, index) => [
        `act${String(index).padStart(2, '0')}`,
        {
          description: 'Acts.',
          input: z.object({}),
          permission: 'write',
          target: 'none' as const,
          effect: 'change' as const,
        },
      ]),
    ),
    messages: {
      en: {
        name: 'Thing',
        plural: 'Things',
        permissions: {
          read: { label: 'See', description: 'See' },
          write: { label: 'Change', description: 'Change' },
          share: { label: 'Share', description: 'Share' },
        },
        operations: {},
        tools: Object.fromEntries(
          Array.from({ length: count }, (_, index) => [
            `act${String(index).padStart(2, '0')}`,
            { name: 'Act', done: 'Acted' },
          ]),
        ),
      },
    },
  });

describe('the model’s tools of the types', () => {
  it('are named after their type, sorted whatever the order of the apps', () => {
    const names = namesOf(catalogOf([MAIL_TYPE, EVENT_TOOLS_TYPE]));
    expect(names).toEqual([
      'calendar_cancel',
      'calendar_destroy',
      'calendar_reschedule',
      'mail_send',
      'mail_write_draft',
    ]);
    expect(namesOf(catalogOf([EVENT_TOOLS_TYPE, MAIL_TYPE]))).toEqual(names);
  });

  it('are those the account allowed, at a provider that can write', () => {
    expect(namesOf(catalogOf([MAIL_TYPE]), ['mail.message:write'])).toEqual(['mail_write_draft']);
    const catalog = catalogOf([MAIL_TYPE]);
    const unwritable = catalog.providers.map((entry) => ({
      ...entry,
      listed: { writable: false, active: true },
    }));
    expect(namesOf({ ...catalog, providers: unwritable })).toEqual([]);
    expect(namesOf({ ...catalog, implemented: [] })).toEqual([]);
  });

  it('add the thing, the place and the files to the input, and say when the person is asked', () => {
    const [send] = createTypeTools(catalogOf([MAIL_TYPE], ['a', 'b']), ALL);
    expect(send?.spec.description).toBe('Send an email. Others receive it: see `personAsked`.');
    expect(send?.spec.input_schema.properties).toMatchObject({
      provider: { enum: ['a', 'b'] },
      files: { type: 'array', maxItems: 3 },
      personAsked: { type: 'boolean' },
    });
    const [cancel] = createTypeTools(catalogOf([EVENT_TOOLS_TYPE]), ALL);
    expect(cancel?.spec.description).toBe('Cancel an event. Can be undone.');
    expect(cancel?.spec.input_schema.required).toContain('ref');
  });

  it('are a hundred at most, the rest told of, a name taken too', () => {
    const skipped: string[] = [];
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((each) => withTools(`${each}.thing`, 20));
    const tools = createTypeTools(
      catalogOf(many),
      many.map(({ id }) => `${id}:write`),
      (name) => skipped.push(name),
    );
    expect(tools).toHaveLength(100);
    expect(skipped).toHaveLength(20);

    const taken: string[] = [];
    const twins = [withTools('a.thing', 1), withTools('a.other', 1)];
    createTypeTools(catalogOf(twins), ['a.thing:write', 'a.other:write'], (name) =>
      taken.push(name),
    );
    expect(taken).toEqual(['a_act00']);
  });
});
