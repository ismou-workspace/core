import { z } from 'zod';

/**
 * Why Artemis is offline: no provider gives a model, the month's limit is reached, or the chosen
 * model's provider doesn't answer.
 */
export const ASLEEP_REASONS = ['no-key', 'provider', 'limit'] as const;

export type AsleepReason = (typeof ASLEEP_REASONS)[number];

/** What Artemis can do, as administrators set it up: each outside service it reaches. */
export const CapabilitiesSchema = z.object({
  /** `null` while Artemis answers. */
  asleep: z.enum(ASLEEP_REASONS).nullable(),
  /**
   * Dormice is set: each account has a computer of its own (a sandbox) Artemis runs commands and
   * keeps files and skills on.
   */
  sandbox: z.boolean(),
  /** Brave Search is set: Artemis shows pictures and products. */
  visuals: z.boolean(),
  /**
   * How people dictate: `live`, their words written as they speak (OpenAI); `recorded`, written
   * once they are done (Melious); `null`, not at all.
   */
  dictation: z.enum(['live', 'recorded']).nullable(),
  /** Artemis searches the web and reads pages. */
  webSearch: z.boolean(),
  /** OpenAI is set: Artemis draws and edits pictures (GPT Image). */
  imageGeneration: z.boolean(),
});

export type Capabilities = z.infer<typeof CapabilitiesSchema>;
