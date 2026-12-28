import {
  BarHostSchema,
  EntityPointerSchema,
  EntityRefSchema,
  PageContextSchema,
} from '@ismou-workspace/contracts';
import { z } from 'zod';

/** The most entities one message carries. */
export const MAX_MESSAGE_ENTITIES = 10;

/** An entity attached to a message: read when it is sent, Melious given it as it was then. */
export const AttachedEntitySchema = EntityRefSchema.extend({
  /** The share it is reached through (`null`: the person's own). */
  via: EntityPointerSchema.nullable().default(null),
});

export type AttachedEntity = z.input<typeof AttachedEntitySchema>;

/** An entity attached to a message, as the conversation shows it. */
export const MessageEntitySchema = EntityRefSchema.extend({
  via: EntityPointerSchema.nullable(),
  title: z.string(),
  /** The app keeping it. */
  providerName: z.string(),
  /** Its content came as a file (a document of a drive), given to Melious like an attachment. */
  file: z.boolean(),
});

export type MessageEntity = z.infer<typeof MessageEntitySchema>;

/**
 * The page a message is written from, in the bar: which app's page, what it shows
 * and what it does (`PageContext`). `pageId` names the embed's load: page actions run there only.
 */
export const TurnPageSchema = z.object({
  pageId: z.string().min(8).max(100),
  host: BarHostSchema,
  context: PageContextSchema,
});

export type TurnPage = z.infer<typeof TurnPageSchema>;

/** The largest file people attach to a message. */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** The most files one message carries. */
export const MAX_ATTACHMENTS = 10;

export const FILE_ORIGINS = ['person', 'assistant'] as const;

/** A file of a conversation: attached by the person, or made by the assistant. */
export const ConversationFileSchema = z.object({
  id: z.string(),
  name: z.string(),
  contentType: z.string(),
  size: z.number().int().nonnegative(),
  origin: z.enum(FILE_ORIGINS),
  /** Just uploaded, she can't open it (no computer): a tool can still save it to an app. */
  closed: z.boolean().optional(),
});

export type ConversationFile = z.infer<typeof ConversationFileSchema>;

/** A page the assistant read or found. */
export const SourceSchema = z.object({
  title: z.string().nullable(),
  url: z.string(),
});

export type Source = z.infer<typeof SourceSchema>;

/** What came of a tool the assistant ran, as people see it (the web client words it). */
export const ToolResultSchema = z.object({
  /** Its output, cut short when long (a command's, a file's text). */
  output: z.string().nullable(),
  /** How a command ended. */
  exitCode: z.number().int().nullable(),
  /** The pages it found or read. */
  sources: z.array(SourceSchema),
  /** The files it made, kept with the conversation. */
  files: z.array(ConversationFileSchema),
  /** Why it failed, as the tool reported it. */
  error: z.string().nullable(),
});

export type ToolResult = z.infer<typeof ToolResultSchema>;

/** The tools an answer runs: the model provider's own (the web), and Artemis's. */
export const TOOL_NAMES = {
  webSearch: 'web_search',
  webFetch: 'web_fetch',
  /** A command run in the account's sandbox. */
  bash: 'bash',
  /** A file of the sandbox read, written, or changed by replacing text. */
  read: 'read',
  write: 'write',
  edit: 'edit',
  /** A file of the assistant's memory read, written whole, changed, added to or deleted. */
  memoryRead: 'memory_read',
  memoryWrite: 'memory_write',
  memoryReplace: 'memory_replace',
  memoryAppend: 'memory_append',
  memoryDelete: 'memory_delete',
  /** A picture drawn, or edited, by OpenAI's GPT Image. */
  generateImage: 'generate_image',
  /** A message sent to the person while the answer goes on: shown as a message of its own. */
  sendMessage: 'send_message',
  /** A reaction to the person's last message, one emoji: shown under its bubble. */
  react: 'react',
  /** Ends the answer without a message: alone after `react`, or when there is nothing to say. */
  staySilent: 'stay_silent',
  /** The person's entities of a type, through the core (`search` narrows them). The types' own
   * tools are named after them (`calendar_reschedule`) and are not listed here. */
  findEntities: 'find_entities',
  readEntity: 'read_entity',
  /** What a thing that is a file holds: read, or copied to the computer. */
  openFile: 'open_file',
  /** A type's data schema, list parameters and tools. */
  describeEntityType: 'describe_entity_type',
  /** An action of the page the person writes from (the bar): run by that page. */
  pageAction: 'page_action',
  /** Finds earlier summaries of a conversation whose earlier turns were compacted. */
  searchSummaries: 'search_summaries',
  /** The full text of one summary, with what its turns did. */
  readSummary: 'read_summary',
  /** Finds the verbatim text of compacted turns. */
  searchTurns: 'search_turns',
  /** The verbatim text of compacted turns, by id. */
  readTurns: 'read_turns',
} as const;

/** How long an approval waits for the person: unanswered, nothing is done. */
export const APPROVAL_TIMEOUT_MS = 10 * 60 * 1000;

/** How long a page action waits for its page: past it, the page is taken as gone. */
export const PAGE_ACTION_TIMEOUT_MS = 30 * 1000;

/** How long a type's tool has to answer; with files to take in, longer. */
export const TOOL_TIMEOUT_MS = 30 * 1000;
export const UPLOAD_TOOL_TIMEOUT_MS = 120 * 1000;

export const ANSWER_STATUSES = ['running', 'complete', 'stopped', 'failed'] as const;

export type AnswerStatus = (typeof ANSWER_STATUSES)[number];

export const ConversationSummarySchema = z.object({
  id: z.string(),
  /** Named after its first message once answered; `null` until then. */
  title: z.string().nullable(),
  /** Whether it is the account's main conversation, the one the assistant's page shows. */
  isMain: z.boolean(),
  updatedAt: z.iso.datetime(),
  /** An answer is being written. */
  running: z.boolean(),
  /** An answer ended while no page followed it, and no page showed it since. */
  unread: z.boolean(),
});

export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

/** An Artemis conversation renamed. */
export const ConversationUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200),
});

export type ConversationUpdate = z.infer<typeof ConversationUpdateSchema>;

/** The longest message people send. */
export const MAX_MESSAGE_LENGTH = 100_000;

/** What a message or a steer carries: its text, its files and the entities it attaches. */
const SentContentShape = {
  text: z.string().trim().max(MAX_MESSAGE_LENGTH),
  fileIds: z.array(z.string()).max(MAX_ATTACHMENTS).default([]),
  entities: z.array(AttachedEntitySchema).max(MAX_MESSAGE_ENTITIES).default([]),
};

/** Something to send: some text, a file or an entity (the same check for a message and a steer). */
const hasSomethingToSend = (input: { text: string; fileIds: string[]; entities: unknown[] }) =>
  input.text !== '' || input.fileIds.length > 0 || input.entities.length > 0;

const SOMETHING_TO_SEND = { message: 'Write something, or attach a file.', path: ['text'] };

/**
 * Something for the assistant to answer: a message after `parentId` (a new one after the last
 * message, or a new version of one, after the message it followed), or a new version of an
 * answer.
 */
export const TurnInputSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('message'),
      parentId: z.string().nullable(),
      ...SentContentShape,
      /** Written in the bar: the page it is written from. */
      page: TurnPageSchema.optional(),
      /** The person's time zone: what Artemis shows them is written in it. */
      timeZone: z.string().max(60).default('UTC'),
      /** A side conversation opened while the main one was busy: it starts knowing its last messages. */
      fromMain: z.boolean().default(false),
    })
    .refine(hasSomethingToSend, SOMETHING_TO_SEND),
  /**
   * Written while an answer is being written: it joins the answer between its steps, as the
   * person's message, without a new message (see `data-steer`). Same content as a message.
   */
  z
    .object({
      kind: z.literal('steer'),
      /** The client's name for it: its `data-queued` and `data-steer` parts carry it. */
      id: z.uuid().optional(),
      ...SentContentShape,
    })
    .refine(hasSomethingToSend, SOMETHING_TO_SEND),
  z.object({
    kind: z.literal('retry'),
    /** The answer to write again. */
    messageId: z.string(),
  }),
]);

export type TurnInput = z.input<typeof TurnInputSchema>;

export const BranchSelectionSchema = z.object({
  /** The version to show: the conversation goes on from it, by its latest answers. */
  messageId: z.string(),
});

export type BranchSelection = z.infer<typeof BranchSelectionSchema>;

/** The home folder of an account's sandbox: relative paths start there. */
export const SANDBOX_HOME = '/home/user';

/**
 * The folder of the sandbox the files people attach are copied to, each in a folder of its own:
 * `attachments/<file id>/<name>`.
 */
export const ATTACHMENTS_FOLDER = `${SANDBOX_HOME}/attachments`;

/** The folder of the sandbox holding the account's skills: a folder each, with its `SKILL.md`. */
export const SKILLS_FOLDER = `${SANDBOX_HOME}/skills`;

export const CONVERSATION_PAGE_LENGTH = 40;

/** Which messages of the version shown to give: the latest, or from one of them. */
export const ConversationPageQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(CONVERSATION_PAGE_LENGTH),
    before: z.string().max(100).optional(),
    after: z.string().max(100).optional(),
    around: z.string().max(100).optional(),
  })
  .refine(
    ({ before, after, around }) => [before, after, around].filter(Boolean).length <= 1,
    'Give one of `before`, `after` and `around`.',
  );

export type ConversationPageQuery = z.output<typeof ConversationPageQuerySchema>;
