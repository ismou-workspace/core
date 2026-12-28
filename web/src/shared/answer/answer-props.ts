import type {
  AttachedEntity,
  PageActionResult,
  TurnPage,
} from '@ismou-workspace/artemis-contracts';
import type { BarEmbedMessage, LocalResult } from '@ismou-workspace/contracts';

/*
 * What the bar and Artemis's answer panel share: neither imports the other.
 */

export type ActionInput = Extract<BarEmbedMessage, { type: 'run-action' }>['input'];

export interface LocalSearchResults {
  locked: boolean;
  results: LocalResult[];
}

/** What the panel may ask of the app framing the bar. */
export interface AnswerHost {
  searchLocally: (query: string) => Promise<LocalSearchResults>;
  /** Runs an action of the page, for Artemis: how it went, once the page says. */
  runAction: (action: string, input: ActionInput) => Promise<PageActionResult>;
  runCommand: (command: string, text?: string) => void;
}

/** What Artemis's answer panel is given by the bar (its `AnswerPanel`). */
export interface AnswerPanelProps {
  /** The host app's page, when the bar is framed over one. */
  page: TurnPage | undefined;
  question: { text: string; attach: AttachedEntity[] } | undefined;
  host: AnswerHost | undefined;
  onNavigate: (url: string) => void;
  onContinue: (conversationId: string) => void;
}
