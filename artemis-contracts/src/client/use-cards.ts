import { useQueries } from '@tanstack/react-query';
import type { EntityCardData } from '../index.ts';
import { cardKeyOf } from './answer-parts.ts';
import { fetchCards } from './things.api.ts';

/** How long a card read again stays fresh. */
const CARDS_STALE_MS = 60_000;

/** The most cards one request reads. */
const BATCH = 50;

/**
 * The cards a conversation shows, read again: one batch per type, under the type's entity lists, so
 * that a change to one of its things refreshes them. A thing gone or out of reach keeps what was
 * read of it, under its new state.
 */
export function useCards(cards: readonly EntityCardData[]): EntityCardData[] {
  const byType = new Map<string, Map<string, EntityCardData>>();
  for (const card of cards) {
    const group = byType.get(card.entity.type) ?? new Map<string, EntityCardData>();
    group.set(cardKeyOf(card.ref, card.occurrence), card);
    byType.set(card.entity.type, group);
  }
  const batches = [...byType].flatMap(([type, group]) => {
    const keys = [...group.keys()].sort();
    return Array.from({ length: Math.ceil(keys.length / BATCH) }, (_, index) => ({
      type,
      cards: keys.slice(index * BATCH, (index + 1) * BATCH).map((key) => {
        const { ref, occurrence } = group.get(key) as EntityCardData;
        return { ref, occurrence };
      }),
    }));
  });
  const results = useQueries({
    queries: batches.map((batch) => ({
      queryKey: ['entities', batch.type, 'artemis-cards', batch.cards] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchCards(batch.cards, signal),
      staleTime: CARDS_STALE_MS,
    })),
  });
  const fresh = new Map(
    results.flatMap(({ data }) =>
      (data?.cards ?? []).map((card) => [cardKeyOf(card.ref, card.occurrence), card] as const),
    ),
  );
  return cards.map((kept) => {
    const card = fresh.get(cardKeyOf(kept.ref, kept.occurrence));
    if (!card) return kept;
    return card.state === 'gone' || card.state === 'unreachable'
      ? { ...kept, state: card.state }
      : card;
  });
}
