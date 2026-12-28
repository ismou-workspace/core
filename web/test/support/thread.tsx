import { setAppTransport } from '@ismou-workspace/app-client';
import { coreTransport } from '@ismou-workspace/app-react';
import type { ArtemisUIMessage, Conversation } from '@ismou-workspace/artemis-contracts';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { CAPABILITIES } from './answer';
import { MEMBER, signedIn } from './fixtures';
import { renderRoute } from './render-route';

export const MAIN = '7a1b9c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d';
export const SIDE = '8b2c0d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e';

export const conversation = (
  messages: ArtemisUIMessage[],
  more: Partial<Conversation> = {},
): Conversation => ({
  id: MAIN,
  title: null,
  isMain: true,
  updatedAt: new Date().toISOString(),
  running: false,
  unread: false,
  messages,
  before: null,
  after: null,
  ...more,
});

let count = 0;

export const person = (text: string, more: Record<string, unknown> = {}): ArtemisUIMessage => {
  const id = `person-${++count}`;
  return {
    id,
    role: 'user',
    parts: [{ type: 'text', text }],
    metadata: { parentId: null, versionIds: [id], createdAt: new Date().toISOString(), ...more },
  };
};

export const answer = (parts: unknown[], more: Record<string, unknown> = {}): ArtemisUIMessage => {
  const id = `answer-${++count}`;
  return {
    id,
    role: 'assistant',
    parts: parts as ArtemisUIMessage['parts'],
    metadata: {
      parentId: null,
      versionIds: [id],
      createdAt: new Date().toISOString(),
      status: 'complete',
      ...more,
    },
  };
};

export const text = (value: string) => ({ type: 'text', text: value, state: 'done' });

export const preferences = {
  responseLength: 'normal',
  showProgress: true,
  showSteps: false,
  developerMode: false,
};

/** Artemis's page at `path` over a stubbed server. */
export function renderThread(routes: StubbedRoutes = {}, path = '/') {
  const fetched = stubFetch({
    ...signedIn(MEMBER),
    'GET /api/artemis/capabilities': () => Response.json(CAPABILITIES),
    'GET /api/artemis/preferences': () => Response.json(preferences),
    'GET /api/artemis/conversations': () => Response.json([]),
    'GET /api/artemis/conversations/main': () => Response.json(conversation([])),
    'GET /api/artemis/entity-types': () => Response.json({ types: [] }),
    ...routes,
  });
  return { fetched, router: renderRoute(path) };
}

/** Uploads answered by the test: the transport sends them outside `fetch`. Call once rendered. */
export function stubUploads(answer: (path: string) => unknown) {
  setAppTransport({
    ...coreTransport,
    upload: async (path) => ({ status: 201, text: JSON.stringify(answer(path)) }),
  });
}
