import { setAppTransport } from '@ismou-workspace/app-client';
import { coreTransport } from '@ismou-workspace/app-react';
import type { ArtemisUIMessage, Wait } from '@ismou-workspace/artemis-contracts';
import { DEFAULT_PREFERENCES } from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { SignedInSession } from '../../src/shared/session/session-gate';
import { MEMBER, signedIn } from './fixtures';

export const CAPABILITIES = {
  asleep: null,
  sandbox: false,
  visuals: false,
  dictation: null,
  webSearch: false,
  imageGeneration: false,
};

/** Renders a part of an answer as a signed-in page holds it; gives what was fetched. */
export function renderAnswer(
  ui: ReactNode,
  routes: StubbedRoutes = {},
  account: AccountWithPermissions = MEMBER,
) {
  setAppTransport(coreTransport);
  const fetched = stubFetch({
    ...signedIn(account),
    'GET /api/artemis/capabilities': () => Response.json(CAPABILITIES),
    ...routes,
  });
  const queryClient = createQueryClient();
  queryClient.setQueryDefaults([], { retry: false });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SignedInSession current={account} preferences={DEFAULT_PREFERENCES} live={false}>
          {ui}
        </SignedInSession>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return fetched;
}

export const CARD = {
  ref: 't3f9a2c1b7e',
  occurrence: null,
  entity: { type: 'calendar.event', providerId: 'calendar', ownerId: 'me', id: 'vet' },
  via: null,
  providerName: 'Calendar',
  card: { shape: 'plain' as const, type: 'calendar.event', typeLabel: 'Event', title: 'Vet' },
  url: 'http://calendar.test/events/vet',
  state: 'here' as const,
};

export const message = (
  parts: ArtemisUIMessage['parts'],
  status: 'running' | 'complete' | 'stopped' | 'failed' = 'complete',
): ArtemisUIMessage => ({
  id: 'answer',
  role: 'assistant',
  metadata: {
    parentId: 'question',
    versionIds: ['answer'],
    createdAt: '2026-12-28T10:00:00Z',
    status,
    ...(status === 'failed' && { error: 'provider' as const }),
  },
  parts,
});

export const APPROVAL: Extract<Wait, { kind: 'approval' }> = {
  kind: 'approval',
  id: 'wait-1',
  toolUseId: 'call-1',
  expiresAt: '2026-12-28T10:10:00Z',
  approval: {
    kind: 'confirmation',
    effect: 'change',
    tool: 'calendar_reschedule',
    toolName: 'Move events',
    type: 'calendar.event',
    typeName: 'Event',
    app: { id: 'calendar', name: 'Calendar', iconUrl: 'http://calendar.test/icon.svg' },
    title: 'Vet',
    recipients: null,
    adds: false,
    card: { shape: 'plain', type: 'calendar.event', typeLabel: 'Event', title: 'Vet' },
    rows: [{ label: 'Time', before: '9:00', after: '10:30' }],
    canAllowRest: true,
    canAlwaysAllow: true,
    canEdit: false,
  },
};
