import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { corePage, holding, json, settingsIndex, showAdmin } from '../../support/admin';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = (...blocks: unknown[]) =>
  showAdmin('/settings/admin/backup', holding('admin:apps:write'), {
    ...settingsIndex(),
    [`GET ${corePage('backup')}`]: () => json({ title: 'Backup', blocks }),
  });

const restore = (checking: string, restarting: string) => ({
  block: 'steps',
  steps: [
    { label: 'Checking the backup…', state: checking },
    { label: 'Restarting Ismou…', state: restarting },
  ],
});

describe('the backup page', () => {
  it('shows a failed backup', async () => {
    show({
      block: 'notice',
      tone: 'danger',
      title: 'The last backup failed',
      text: 'Disk full. The previous ones are safe.',
    });
    expect(await screen.findByText('Disk full. The previous ones are safe.')).toBeTruthy();
  });

  it('keeps the page while a backup is checked', async () => {
    show(restore('running', 'to-come'));
    expect(await screen.findByText('Checking the backup…')).toBeTruthy();
    expect(screen.queryByText('This page continues by itself.')).toBeNull();
  });

  it('waits for Ismou once it restarts', async () => {
    show(restore('done', 'running'));
    expect(await screen.findByText('This page continues by itself.')).toBeTruthy();
  });
});
