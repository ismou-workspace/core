/** Artemis's pages: her home is the main conversation; the others are side ones. */
export const ARTEMIS_PATHS = {
  main: '/',
  newConversation: '/conversations/new',
  conversation: '/conversations/:conversationId',
} as const;

/** The message the page opens at, marked for a moment. */
export const MESSAGE_PARAM = 'message';

export const conversationPath = (conversationId: string) =>
  ARTEMIS_PATHS.conversation.replace(':conversationId', encodeURIComponent(conversationId));
