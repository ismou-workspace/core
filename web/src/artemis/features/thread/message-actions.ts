import type { ThreadSession } from './use-thread-session';

/** What a message asks of the page: the same object for as long as the page shows. */
export type MessageActions = Pick<ThreadSession, 'edit' | 'regenerate' | 'showVersion' | 'say'> & {
  seeSteps: (messageId: string) => void;
  /** Opens a message in place to be written again with `draft`; without one, closes it. */
  setEditing: (messageId: string, draft: string | undefined) => void;
  navigate: (url: string) => void;
  /** Developer mode: a person's message as the model is given it. */
  seeRaw?: ((messageId: string) => void) | undefined;
};
