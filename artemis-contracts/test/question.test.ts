// @vitest-environment jsdom
import { createQueryClient } from '@ismou-workspace/app-client';
import type { StubbedRequest } from '@ismou-workspace/app-client/testing';
import { fillPath } from '@ismou-workspace/contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useQuestion } from '../src/client/use-question.ts';
import { ARTEMIS_API_PATHS, type Conversation } from '../src/index.ts';

const MAIN = '7d1f0e9c-3f4b-4a55-9b1e-5d8f2c6a7b10';

const main = (running: boolean): Conversation => ({
  id: MAIN,
  title: null,
  isMain: true,
  updatedAt: '2026-12-28T10:00:00.000Z',
  running,
  unread: false,
  messages: [],
  before: null,
  after: null,
});

async function ask(running: boolean) {
  const calls: { url: string; body: unknown }[] = [];
  const answered = ({ url, init }: StubbedRequest) => {
    calls.push({ url: url.pathname, body: JSON.parse(String(init?.body)) });
    return new Response(new ReadableStream({ start: (controller) => controller.close() }));
  };
  const fake = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input), 'http://web.test');
    return url.pathname === ARTEMIS_API_PATHS.mainConversation
      ? Response.json(main(running))
      : answered({ url, init });
  });
  vi.stubGlobal('fetch', fake);
  const client = createQueryClient();
  const { result } = renderHook(() => useQuestion(), {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children),
  });
  await act(() => result.current.ask({ text: 'What is on this week?' }));
  return { sent: calls[0], result };
}

describe('useQuestion', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks in the main conversation', async () => {
    const { sent, result } = await ask(false);
    expect(sent?.url).toBe(fillPath(ARTEMIS_API_PATHS.turns, { conversationId: MAIN }));
    expect(sent?.body).toMatchObject({ kind: 'message', fromMain: false });
    expect(result.current.conversationId).toBe(MAIN);
  });

  it('opens a side conversation while the main one is answering', async () => {
    const { sent, result } = await ask(true);
    expect(result.current.conversationId).not.toBe(MAIN);
    expect(sent?.body).toMatchObject({ fromMain: true, parentId: null });
  });
});
