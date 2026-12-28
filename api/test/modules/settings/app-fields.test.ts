import { describe, expect, it } from 'vitest';
import { type AppField, createAppFields } from '../../../src/modules/settings/app-fields';

/* The apps a field of kind `app` lists for one that handles a kind (providers: see the routes). */

const app = (id: string, name: string, handles = {}) => ({
  id,
  name,
  handles,
  provides: {},
  providers: {},
});

const HANDLES = { 'notes.note': { open: ['plain'] } };

const appFields = createAppFields({
  appService: {
    list: () =>
      [
        app('writer', 'Writer', HANDLES),
        app('viewer', 'Viewer', HANDLES),
        app('other', 'Other'),
      ] as never,
    find: () => undefined,
  },
  consents: { exists: (_, appId) => appId !== 'viewer', findPermissions: () => [] },
});

const field: AppField = {
  kind: 'app',
  id: 'editor',
  label: 'Editor',
  from: { handles: { type: 'notes.note', action: 'open', kind: 'plain' } },
  value: 'viewer',
  options: [{ value: 'download', label: 'Download' }],
};

const asker = { accountId: 'ada', locale: 'fr', appId: 'drive' } as const;

describe('app fields', () => {
  it('list the allowed apps handling the action, then the app’s own choices', () => {
    const filled = appFields.fill({ blocks: [{ fields: [field] }] }, asker);

    expect(filled.blocks[0]?.fields[0]).toMatchObject({
      // The app picked before is no longer allowed: the first one listed shows.
      value: 'writer',
      options: [
        { value: 'writer', label: 'Writer' },
        { value: 'download', label: 'Download' },
      ],
    });
    expect(appFields.lists(field, asker, 'download')).toBe(true);
    expect(appFields.lists(field, asker, 'viewer')).toBe(false);
  });
});
