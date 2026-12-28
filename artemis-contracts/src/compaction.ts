import { z } from 'zod';

/** One tool call of a compacted span: what it was given, and how it ended. */
export const CompactionLedgerEntrySchema = z.object({
  /** The turn's ordinal on the version the span was made on. */
  turn: z.number().int().positive(),
  tool: z.string(),
  input: z.string(),
  /** `done`, `failed: …`, or `attached` for a file the person sent. */
  outcome: z.string(),
});

export type CompactionLedgerEntry = z.infer<typeof CompactionLedgerEntrySchema>;

/**
 * A span of turns the model no longer sees verbatim: summarised, and kept as the summary. Shown to
 * administrators in developer mode.
 */
export const CompactionGroupSchema = z.object({
  /** Its short id, as the model names it (`s-` and five characters). */
  id: z.string(),
  /** The last message of the span: the group ends after it. */
  endMessageId: z.string(),
  firstTurn: z.number().int().positive(),
  lastTurn: z.number().int().positive(),
  small: z.string(),
  detailed: z.string(),
  keywords: z.array(z.string()),
  ledger: z.array(CompactionLedgerEntrySchema),
  /** The model that wrote the summary. */
  model: z.string(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
});

export type CompactionGroup = z.infer<typeof CompactionGroupSchema>;

/**
 * What the next request of a version weighs, as compaction counts it: estimated from the text, so
 * it is the figure the trigger is compared with, not the provider's count.
 */
export const CompactionBudgetSchema = z.object({
  /** The prompt of the next request: its kept turns, the summaries shown, and the overhead. */
  tokens: z.number().int().nonnegative(),
  /** The kept turns, verbatim. */
  turnTokens: z.number().int().nonnegative(),
  /** The summaries shown to the model. */
  summaryTokens: z.number().int().nonnegative(),
  /** The system prompt and the tools. */
  overheadTokens: z.number().int().nonnegative(),
  /** The prompt size at which an answer's end compacts. */
  triggerTokens: z.number().int().positive(),
  /** The model's window. */
  windowTokens: z.number().int().positive(),
  /** The full turns kept verbatim. */
  turns: z.number().int().nonnegative(),
  /** The full turns the spans cover. */
  compactedTurns: z.number().int().nonnegative(),
  /** The summaries shown to the model. */
  summariesShown: z.number().int().nonnegative(),
  /** Whether the kept turns can be compacted now: a single full turn cannot. */
  compactable: z.boolean(),
});

export type CompactionBudget = z.infer<typeof CompactionBudgetSchema>;

/** `idle`, `compacting` (a span is being written), or `paused` after repeated failures. */
export const CompactionStatusSchema = z.enum(['idle', 'compacting', 'paused']);

export type CompactionStatus = z.infer<typeof CompactionStatusSchema>;

/** A person's message as the model is given it, for developer mode. */
export const RawMessageSchema = z.object({ content: z.string() });

export type RawMessage = z.infer<typeof RawMessageSchema>;

/** The compaction of a conversation's version shown, for developer mode. */
export const ConversationCompactionSchema = z.object({
  status: CompactionStatusSchema,
  budget: CompactionBudgetSchema,
  spans: z.array(CompactionGroupSchema),
});

export type ConversationCompaction = z.infer<typeof ConversationCompactionSchema>;
