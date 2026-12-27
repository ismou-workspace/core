import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_ASSISTANT_EMBED_PATH,
  CORE_ASSISTANT_EMBED_SIGNED_IN_PATH,
} from '@ismou-workspace/core-contracts';
import { CORE_WEB_PATHS } from '../app.paths';

/** Pages of Artemis's web client. */
export const ARTEMIS_WEB_PATHS = {
  /** The account's main conversation: Artemis's chat, the one its panel writes in. */
  home: CORE_WEB_PATHS.home,
  /** A side conversation, the version shown: an id not held yet is a side chat not started. */
  conversation: '/conversations/:conversationId',
  /** The settings: the account's preferences. */
  settings: '/settings',
  /** The settings: what Artemis remembers about the account. */
  memorySettings: '/settings/memory',
  /** The settings: the account's locally stored skills. */
  skillsSettings: '/settings/skills',
  /** The settings: what can't be undone (every conversation deleted, the memory forgotten). */
  dangerSettings: '/settings/danger',
  /** The outside services, in Admin: for administrators of the platform's apps. */
  adminSettings: CORE_WEB_PATHS.artemisSettings,
  /** Artemis's panel, framed by every app's dock: a page with a bundle of its own. */
  embed: CORE_ASSISTANT_EMBED_PATH,
  /** Where the embed's sign-in popup comes back to: it closes itself. */
  embedSignedIn: CORE_ASSISTANT_EMBED_SIGNED_IN_PATH,
} as const;

export const conversationPath = (conversationId: string) =>
  fillPath(ARTEMIS_WEB_PATHS.conversation, { conversationId });

/** The search parameter of a conversation's page naming the message to show, scrolled to. */
export const MESSAGE_SEARCH_PARAM = 'message';

/** A conversation, at one of its messages (on its version, shown if another was). */
export const messagePath = (conversationId: string, messageId: string) =>
  `${conversationPath(conversationId)}?${new URLSearchParams({ [MESSAGE_SEARCH_PARAM]: messageId })}`;
