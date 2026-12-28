import {
  BarValueSchema,
  EntityCardSchema,
  PageActionNameSchema,
  ToolEffectSchema,
} from '@ismou-workspace/contracts';
import { z } from 'zod';
import { ThingRefSchema } from './entity-cards';

/*
 * What an answer waits for (the person's agreement, a page's action), and the trace of what it
 * did.
 */

/** What Artemis is about to do, as the person agrees to it. The core writes it, never the model. */
export const ApprovalSchema = z.object({
  /** `proposal` for a message about to leave, `confirmation` for the rest. */
  kind: z.enum(['proposal', 'confirmation']),
  effect: ToolEffectSchema,
  /** The model's tool: `calendar_reschedule`. */
  tool: z.string(),
  /** Its label: "Move events". */
  toolName: z.string(),
  type: z.string(),
  /** The type's name: "Event". */
  typeName: z.string(),
  app: z.object({ id: z.string(), name: z.string(), iconUrl: z.string().nullable() }),
  title: z.string(),
  /** Who it goes to, written: what the preview's `to` slot reads in what it is given. */
  recipients: z.string().nullable(),
  /** It acts on no existing thing: it makes one. */
  adds: z.boolean(),
  /** The tool's preview over what it is given. */
  card: EntityCardSchema,
  /** Written in the person's language and time zone. */
  rows: z
    .array(
      z.object({ label: z.string(), before: z.string().nullable(), after: z.string().nullable() }),
    )
    .max(12),
  /** The buttons the core allows. */
  canAllowRest: z.boolean(),
  canAlwaysAllow: z.boolean(),
  canEdit: z.boolean(),
});

export type Approval = z.infer<typeof ApprovalSchema>;

const WaitBaseSchema = z.object({
  id: z.string(),
  /** The tool call waiting. */
  toolUseId: z.string(),
  /** Unanswered by then, it ends: nothing is done, a page taken as gone. */
  expiresAt: z.iso.datetime(),
});

/** What an answer being written waits for. */
export const WaitSchema = z.discriminatedUnion('kind', [
  WaitBaseSchema.extend({ kind: z.literal('approval'), approval: ApprovalSchema }),
  WaitBaseSchema.extend({
    kind: z.literal('page-action'),
    /** The page (an embed's load) that sent the message: it alone runs the action. */
    pageId: z.string(),
    action: PageActionNameSchema,
    input: BarValueSchema,
  }),
]);

export type Wait = z.infer<typeof WaitSchema>;

export const APPROVAL_DECISIONS = ['allow', 'allow-rest', 'always', 'edit', 'deny'] as const;

export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];

/** How an approval ended. */
export const APPROVAL_OUTCOMES = [
  'allowed',
  'allowed-rest',
  'always',
  'edited',
  'denied',
  'expired',
  'superseded',
] as const;

export type ApprovalOutcome = (typeof APPROVAL_OUTCOMES)[number];

/** How a page action went, as the page answered it. */
export const PageActionResultSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    output: BarValueSchema,
    /** The trace's words, in the person's language. */
    label: z.string().trim().max(120).optional(),
    /** Another of the page's actions reversing this one. */
    undo: z.object({ action: PageActionNameSchema, input: BarValueSchema }).optional(),
  }),
  z.object({ ok: z.literal(false), error: z.string().max(500) }),
]);

export type PageActionResult = z.infer<typeof PageActionResultSchema>;

/** An answer to a wait (`turnWait`). */
export const WaitAnswerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('approval'), decision: z.enum(APPROVAL_DECISIONS) }),
  z.object({
    kind: z.literal('page-action'),
    pageId: z.string().min(1).max(100),
    result: PageActionResultSchema,
  }),
]);

export type WaitAnswer = z.infer<typeof WaitAnswerSchema>;

/** `goTo` is the draft's address after `edit`. */
export const WaitAnswerResultSchema = z.object({ goTo: z.string().nullable() });

export type WaitAnswerResult = z.infer<typeof WaitAnswerResultSchema>;

/** One thing an answer did, with where to see it and whether it can be taken back. */
export const ActionTraceSchema = z.object({
  toolUseId: z.string(),
  appId: z.string(),
  /** "Moved “Vet”", in the person's language. */
  text: z.string(),
  /** `null` for a page action. */
  effect: ToolEffectSchema.nullable(),
  ref: ThingRefSchema.nullable(),
  url: z.string().nullable(),
  undo: z.enum(['none', 'available', 'running', 'done', 'refused']),
});

export type ActionTrace = z.infer<typeof ActionTraceSchema>;
