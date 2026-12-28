import { z } from 'zod';

export const RESPONSE_LENGTHS = ['short', 'normal', 'detailed'] as const;

export type ResponseLength = (typeof RESPONSE_LENGTHS)[number];

/** How one account likes Artemis. */
export const PreferencesSchema = z.object({
  responseLength: z.enum(RESPONSE_LENGTHS),
  /** Artemis says what she is doing as she does it. */
  showProgress: z.boolean(),
  /** Answers show the steps they took and how long each was. */
  showSteps: z.boolean(),
  /**
   * Developer mode, for an administrator of the platform's apps: their conversations show where
   * each compacted span of turns is, and what it holds.
   */
  developerMode: z.boolean(),
});

export type Preferences = z.infer<typeof PreferencesSchema>;
