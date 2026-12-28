import { CORE_API_PATHS, fillPath } from '@ismou-workspace/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ItemPicker } from '../../../../src/artemis/features/composer/item-picker';
import { renderAnswer } from '../../../support/answer';
import { file } from '../../../support/bar';

const TYPE = {
  id: 'drive.file',
  name: 'File',
  plural: 'Files',
  appId: 'drive',
  appName: 'Drive',
  iconUrl: null,
  shape: 'file',
  files: true,
};

const DEFINITION = {
  id: 'drive.file',
  version: 1,
  parent: null,
  searchable: true,
  titleFields: ['name'],
  schema: { type: 'object', properties: { name: { type: 'string' } } },
  permissions: { read: null, share: 'read' },
  operations: { list: 'read', read: 'read' },
  messages: {
    en: {
      name: 'File',
      plural: 'Files',
      permissions: {
        read: { label: 'Read', description: 'Read files.' },
        share: { label: 'Share', description: 'Share files.' },
      },
      operations: {},
    },
  },
  view: { shape: 'file', name: { field: 'name' } },
};

const provider = (available: boolean) => ({
  id: 'drive',
  name: 'Drive',
  url: 'http://drive.test/',
  iconUrl: 'http://drive.test/icon.svg',
  operations: ['list', 'read'],
  available,
  consented: true,
  external: false,
  active: true,
  writable: true,
});

function open(names: string[], { max = 10, available = true } = {}) {
  const onPick = vi.fn();
  renderAnswer(<ItemPicker type={TYPE} max={max} onClose={() => {}} onPick={onPick} />, {
    [`GET ${CORE_API_PATHS.entityTypes}`]: () => Response.json({ types: [DEFINITION] }),
    [`GET ${fillPath(CORE_API_PATHS.entities, { type: 'drive.file' })}`]: () =>
      Response.json({
        providers: [provider(available)],
        entities: names.map((name) => file(name, name)),
      }),
  });
  return onPick;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the item picker', () => {
  it('adds what is checked', async () => {
    const onPick = open(['Budget', 'Plan']);

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Budget' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Plan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 2' }));

    expect(onPick).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'Budget', title: 'Budget' }),
      expect.objectContaining({ id: 'Plan' }),
    ]);
  });

  it('takes no more than the message may hold', async () => {
    open(['Budget', 'Plan'], { max: 1 });

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Budget' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Plan' }));

    expect(screen.getByText('You can add up to 10 items')).toBeDefined();
    expect(screen.getByRole('checkbox', { name: 'Plan' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('says an app does not answer, and that nothing is there', async () => {
    open([], { available: false });
    expect(await screen.findByText(/Drive isn’t responding/)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();
    cleanup();

    open([]);
    await waitFor(() => expect(screen.getByText('Nothing here yet')).toBeDefined());
  });
});
