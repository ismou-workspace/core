import type { LiveTopic } from '@ismou-workspace/contracts';

/* Contract between the clients of Artemis and its API. */

/** Route patterns of the Artemis API. */
export const ARTEMIS_API_PATHS = {
  /**
   * GET → `AppSessionState`, signed in: who a device's Artemis app speaks to, with its access
   * token (the web client holds the core's session already).
   */
  session: '/api/artemis/session',
  /** GET → `Capabilities`: what Artemis can do, as its administrators set it up. */
  capabilities: '/api/artemis/capabilities',
  /**
   * GET → `ConversationSummary[]`, the account's conversations, the main one included, latest
   * first; DELETE → 204: deletes every conversation of the account, with its files.
   */
  conversations: '/api/artemis/conversations',
  /**
   * GET → `Conversation`: the account's main conversation, the one the assistant's page shows,
   * created empty when it does not exist yet.
   */
  mainConversation: '/api/artemis/conversations/main',
  /**
   * GET → `Conversation`, with the messages of the version shown, of any of the account's
   * conversations; PATCH `ConversationUpdate` → `ConversationSummary` and DELETE → 204, with its
   * files.
   */
  conversation: '/api/artemis/conversations/:conversationId',
  /**
   * POST `TurnInput` → the answer, streamed as the AI SDK's UI message chunks (server-sent
   * events): to a message (new, or an edited one), or an answer again. A first message to an
   * unknown id (a UUID the client chose) starts a side conversation under it. A steer (while an
   * answer is written) → 204: it joins that answer; 409 when none is being written.
   */
  turns: '/api/artemis/conversations/:conversationId/turns',
  /**
   * GET → the answer being written, streamed from its start as `turns` streams it (204 when
   * none); DELETE → 204: stops it, keeping what was written.
   */
  turn: '/api/artemis/conversations/:conversationId/turn',

  /**
   * POST `WaitAnswer` → `WaitAnswerResult`: answers what the answer being written waits for (an
   * approval, a page action's result); 404 when it waits for no such thing, 409 once answered.
   */
  turnWait: '/api/artemis/conversations/:conversationId/turn/waits/:waitId',
  /** PUT `BranchSelection` → `Conversation`: shows another version of a message. */
  branch: '/api/artemis/conversations/:conversationId/branch',
  /**
   * GET → `ConversationCompaction`: the compaction of the version shown (its status, its budget and
   * its compacted spans), for an administrator with developer mode on (403 otherwise).
   */
  compaction: '/api/artemis/conversations/:conversationId/compaction',
  /**
   * GET → `RawMessage`: a person's message (or a steer) as the model is given it, tags included,
   * for an administrator with developer mode on (403 otherwise).
   */
  rawMessage: '/api/artemis/conversations/:conversationId/messages/:messageId/raw',
  /** POST multipart (`file`) → `ConversationFile`: a file to attach to the next message. */
  files: '/api/artemis/files',
  /** GET → the file's content: an attachment, or a file the assistant made. */
  fileContent: '/api/artemis/files/:fileId/content',
  /**
   * POST multipart (`audio`, a recording) → `Transcription`: what the person dictated, as text,
   * when dictation is transcribed once recorded (Melious).
   */
  transcriptions: '/api/artemis/transcriptions',
  /**
   * POST → `TranscriptionSession`: a short-lived secret opening a live transcription with the
   * provider, when dictation is written as it is spoken (OpenAI).
   */
  transcriptionSessions: '/api/artemis/transcriptions/sessions',
  /** GET → `Preferences`: the account's own, set in its settings pages. */
  preferences: '/api/artemis/preferences',
  /**
   * POST `CardsInput` → `Cards`: the things answers show, read again now.
   */
  cards: '/api/artemis/cards',
  /** GET → `AttachableTypes`: the types the attach menu offers. */
  entityTypes: '/api/artemis/entity-types',
  /**
   * GET → `text/markdown`: the version shown of a conversation, as a file to keep.
   */
  conversationExport: '/api/artemis/conversations/:conversationId/export',
  /** POST → `ActionTrace`: takes back what an answer did; 409 when it can't be or is done. */
  traceUndo: '/api/artemis/conversations/:conversationId/traces/:toolUseId/undo',
  /** GET `?query=&count=` → `ImageResult[]`: pictures found on the web. */
  imageSearch: '/api/artemis/visuals/images',
  /** GET → a picture found on the web, served by Artemis (never fetched by the browser). */
  picture: '/api/artemis/visuals/pictures/:pictureId',
  /** GET `?name=&link=` → `ProductLookup`: a product's page and picture. */
  productLookup: '/api/artemis/visuals/products',
  /** GET → a site's small icon (`/favicon.ico`), served by Artemis: a source's badge shows it. */
  favicon: '/api/artemis/visuals/favicons/:host',
  /**
   * GET `SearchQuery` (`?q=&kind=`) → `SearchResults`: the account's conversations (by title) and
   * the messages of those conversations matching the query; with none, the latest conversations.
   */
  search: '/api/artemis/search',
} as const;

/**
 * The live-update topics of Artemis's own data (see the SDK's live updates): each is the root of
 * its query keys in the clients, reported by the server when that data changes for the account.
 */
export const ARTEMIS_TOPICS = {
  /** The account's conversations: the list, each one, its messages, the main one included. */
  conversations: 'conversations',
  /** What Artemis can do, asleep or not. */
  capabilities: 'capabilities',
  /** How the account likes her. */
  preferences: 'preferences',
} as const satisfies Record<string, LiveTopic>;
