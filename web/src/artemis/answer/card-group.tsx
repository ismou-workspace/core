import type { EntityCardData } from '@ismou-workspace/artemis-contracts';
import { cardKeyOf, useCards } from '@ismou-workspace/artemis-contracts/client';
import { EntityCard } from '@ismou-workspace/ui';
import { useAnswerMessages } from './translations';

export interface CardGroupProps {
  cards: EntityCardData[];
  /** Where a card opens; the browser loads its address without one. */
  onOpen?: ((url: string) => void) | undefined;
}

/** The things an answer shows, as they are now: one gone or out of reach says so. */
export function CardGroup({ cards, onOpen }: CardGroupProps) {
  const t = useAnswerMessages();
  const open = onOpen ?? ((url: string) => window.location.assign(url));
  return (
    <ul className="grid w-full max-w-115 grid-cols-1 gap-2">
      {useCards(cards).map(({ ref, occurrence, card, url, state }) => (
        <li key={cardKeyOf(ref, occurrence)} className="grid min-w-0 grid-cols-1 gap-1">
          <EntityCard card={card} {...(url && state === 'here' && { onOpen: () => open(url) })} />
          {(state === 'gone' || state === 'no-access') && (
            <p className="text-grey text-small">{state === 'gone' ? t.cardGone : t.cardNoAccess}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
