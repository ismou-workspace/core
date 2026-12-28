import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import {
  ARTEMIS_TOPICS,
  type ArtemisUIMessage,
  type Conversation,
  type ConversationSummary,
  type ConversationUpdate,
} from '../index.ts';
import { appendPage, mergePage, prependPage } from './conversation-pages.ts';
import {
  type ConversationPage,
  deleteAllConversations,
  deleteConversation,
  fetchConversation,
  fetchConversations,
  fetchMainConversation,
  selectBranch,
  updateConversation,
} from './conversations.api.ts';
import { searchQueryKeys } from './use-search.ts';

/** The queries of the account's conversations: their root is their live topic. */
export const conversationQueryKeys = {
  all: [ARTEMIS_TOPICS.conversations] as const,
  list: () => [...conversationQueryKeys.all, 'list'] as const,
  main: () => [...conversationQueryKeys.all, 'main'] as const,
  detail: (conversationId: string) => [...conversationQueryKeys.all, conversationId] as const,
};

/** The account's conversations, the main one included, latest first. */
export function useConversations() {
  return useQuery({
    queryKey: conversationQueryKeys.list(),
    queryFn: ({ signal }) => fetchConversations(signal),
  });
}

/** A conversation as far as it is read: more of it is read on demand, at both ends. */
export interface ConversationPages {
  conversation: Conversation | undefined;
  messages: ArtemisUIMessage[];
  hasBefore: boolean;
  hasAfter: boolean;
  loadBefore(): Promise<void>;
  loadAfter(): Promise<void>;
  isPending: boolean;
  isError: boolean;
  refetch(): void;
}

type FetchPage = (signal: AbortSignal | undefined, page: ConversationPage) => Promise<Conversation>;

function useConversationPages(
  queryKey: readonly unknown[],
  fetchPage: FetchPage,
  { around, enabled }: { around?: string; enabled: boolean },
): ConversationPages {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const read = queryClient.getQueryData<Conversation>(queryKey);
      // Read around a message once: later reads are of the same place.
      const page = await fetchPage(signal, around === undefined ? {} : { around });
      return mergePage(queryClient.getQueryData<Conversation>(queryKey) ?? read, page);
    },
    enabled,
  });
  const conversation = query.data;
  const loading = useRef(false);

  async function load(end: 'before' | 'after') {
    const from = conversation?.[end];
    if (!from || loading.current) return;
    loading.current = true;
    try {
      const page = await fetchPage(undefined, { [end]: from });
      const join = end === 'before' ? prependPage : appendPage;
      // Only if nothing else moved that end meanwhile.
      queryClient.setQueryData<Conversation>(queryKey, (read) =>
        read && read[end] === from ? join(read, page) : read,
      );
    } finally {
      loading.current = false;
    }
  }

  return {
    conversation,
    messages: conversation?.messages ?? [],
    hasBefore: Boolean(conversation?.before),
    hasAfter: Boolean(conversation?.after),
    loadBefore: () => load('before'),
    loadAfter: () => load('after'),
    isPending: query.isPending,
    isError: query.isError,
    refetch: () => void query.refetch(),
  };
}

/** A conversation read is no longer unread: the server cleared its mark as it gave it. */
function markRead(queryClient: QueryClient, conversation: Conversation) {
  queryClient.setQueryData<ConversationSummary[]>(conversationQueryKeys.list(), (list) =>
    list?.map((summary) =>
      summary.id === conversation.id && summary.unread ? { ...summary, unread: false } : summary,
    ),
  );
}

/**
 * The account's main conversation, the one the assistant's page shows: the server creates it
 * empty on first read. Its messages are kept as a conversation too, so `useConversation` finds them.
 */
export function useMainConversation({ around }: { around?: string } = {}) {
  const queryClient = useQueryClient();
  return useConversationPages(
    around === undefined ? conversationQueryKeys.main() : [...conversationQueryKeys.main(), around],
    async (signal, page) => {
      const conversation = await fetchMainConversation(signal, page);
      // Seeds the conversation's own query, never overwrites it: it may hold something newer.
      const detail = conversationQueryKeys.detail(conversation.id);
      if (!page.before && !page.after && queryClient.getQueryData(detail) === undefined) {
        queryClient.setQueryData(detail, conversation);
      }
      return conversation;
    },
    { around, enabled: true },
  );
}

/** A conversation, the version shown. Shown, it is read: its answers are no longer new. */
export function useConversation(
  conversationId: string | undefined,
  { around }: { around?: string } = {},
) {
  const queryClient = useQueryClient();
  const detail = conversationQueryKeys.detail(conversationId ?? '');
  return useConversationPages(
    around === undefined ? detail : [...detail, around],
    async (signal, page) => {
      const conversation = await fetchConversation(conversationId ?? '', signal, page);
      markRead(queryClient, conversation);
      return conversation;
    },
    // None for a conversation not started yet.
    { around, enabled: conversationId !== undefined },
  );
}

/** Reads the conversation (and the list) again: after an answer, a rename, a deletion. */
export async function refreshConversation(queryClient: QueryClient, conversationId?: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: conversationQueryKeys.list() }),
    conversationId &&
      queryClient.invalidateQueries({ queryKey: conversationQueryKeys.detail(conversationId) }),
  ]);
}

/** `refreshConversation`, in the client's query client. */
export function useRefreshConversation() {
  const queryClient = useQueryClient();
  return useCallback(
    (conversationId?: string) => refreshConversation(queryClient, conversationId),
    [queryClient],
  );
}

/** Renames a conversation. */
export function useUpdateConversation() {
  const queryClient = useQueryClient();
  const refresh = useRefreshConversation();
  return useMutation({
    mutationFn: ({
      conversationId,
      update,
    }: {
      conversationId: string;
      update: ConversationUpdate;
    }) => updateConversation(conversationId, update),
    onSuccess: (_summary, { conversationId }) =>
      Promise.all([
        refresh(conversationId),
        queryClient.invalidateQueries({ queryKey: searchQueryKeys.all }),
      ]),
  });
}

/** Deletes a conversation with its files. */
export function useDeleteConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteConversation,
    onSuccess: (_result, conversationId) => {
      queryClient.removeQueries({ queryKey: conversationQueryKeys.detail(conversationId) });
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationQueryKeys.list() }),
        queryClient.invalidateQueries({ queryKey: searchQueryKeys.all }),
      ]);
    },
  });
}

/**
 * Deletes every conversation of the account, with their files: the main one is created empty again
 * when it is read next.
 */
export function useDeleteAllConversations() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAllConversations,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: searchQueryKeys.all }),
      ]),
  });
}

/** Shows another version of a message: the conversation comes back, going on from it. */
export function useSelectBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ conversationId, messageId }: { conversationId: string; messageId: string }) =>
      selectBranch(conversationId, messageId),
    onSuccess: (conversation: Conversation) =>
      queryClient.setQueryData(conversationQueryKeys.detail(conversation.id), conversation),
  });
}
