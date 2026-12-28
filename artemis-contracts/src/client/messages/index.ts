import { type ArtemisClientMessages, en } from './en.ts';
import { fr } from './fr.ts';

export type { ArtemisClientMessages };

/** The words the client's functions give, by language. */
export const ARTEMIS_CLIENT_MESSAGES = { en, fr } as const;

/** The words of an answer's steps (`describeToolStep`), in one language. */
export type ToolStepMessages = ArtemisClientMessages['steps'];

/** The words of an answer's steps, by language. */
export const TOOL_STEP_MESSAGES = { en: en.steps, fr: fr.steps } as const;
