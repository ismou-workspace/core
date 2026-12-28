import { SECURITY_EVENTS } from '@ismou-workspace/contracts';
import { createSilentLogger } from '@ismou-workspace/server-kit';
import { describe, expect, it, vi } from 'vitest';
import { createAccountUpdateNotifier } from '../../../src/modules/apps/account-update-notifier.service';
import type { RegisteredApp } from '../../../src/modules/apps/app.repository';

const registered = (id: string) => ({ app: { id } }) as unknown as RegisteredApp;

describe('the account update notifier', () => {
  it('tells every enrolled app, one failing stopping none', async () => {
    const deliver = vi.fn(async (app: { id: string }, _event: string, _subject: string) => {
      if (app.id === 'notes') throw new Error('down');
    });
    const notifier = createAccountUpdateNotifier({
      apps: { list: () => [registered('notes'), registered('drive')] },
      securityEvents: { deliver },
      logger: createSilentLogger(),
    });

    notifier.notify('account-1');

    await vi.waitFor(() => expect(deliver).toHaveBeenCalledTimes(2));
    expect(deliver.mock.calls.map(([app, event, subject]) => [app.id, event, subject])).toEqual([
      ['notes', SECURITY_EVENTS.accountUpdated, 'account-1'],
      ['drive', SECURITY_EVENTS.accountUpdated, 'account-1'],
    ]);
  });
});
