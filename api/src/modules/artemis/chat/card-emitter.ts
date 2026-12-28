import type { Logger } from '@ismou-workspace/server-kit';
import type { AnswerCards } from '../cards/card.service';
import { cardKeyOf, thingLinksIn } from '../cards/thing-links';
import type { AnswerContent } from '../conversations/message-content';
import type { TurnHandle } from './turn-registry';

/**
 * The cards of one answer: each link to a thing its text finishes is read, shown, and kept with
 * the answer.
 */
export function createCardEmitter(
  cards: AnswerCards,
  content: AnswerContent,
  handle: Pick<TurnHandle, 'emit'>,
  logger: Logger,
) {
  const asked = new Set<string>();
  const reading: Promise<void>[] = [];

  return {
    note(text: string): void {
      for (const link of thingLinksIn(text)) {
        const key = cardKeyOf(link);
        if (asked.has(key)) continue;
        asked.add(key);
        reading.push(
          cards
            .cardOf(link)
            .then((card) => {
              // A thing that can't be read now stays its title in the text.
              if (card?.state !== 'here') return;
              content.cards ??= [];
              content.cards.push(card);
              handle.emit({ type: 'card', card });
            })
            .catch((error: unknown) => logger.warn({ err: error }, 'A card could not be made.')),
        );
      }
    },

    /** Once every card asked for is in. */
    async settled(): Promise<void> {
      await Promise.all(reading);
    },
  };
}

export type CardEmitter = ReturnType<typeof createCardEmitter>;
