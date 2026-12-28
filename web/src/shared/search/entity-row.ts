import { entityCard } from '@ismou-workspace/app-react';
import type {
  Entity,
  EntityCard,
  EntityTypeDefinition,
  ProviderSummary,
} from '@ismou-workspace/contracts';
import type { MediaProps } from '@ismou-workspace/ui';

function partsOf(card: EntityCard, locale: string): { detail?: string; media: MediaProps } {
  switch (card.shape) {
    case 'record':
      return {
        detail: card.subtitle,
        media: card.image
          ? { image: card.image }
          : { icon: card.icon ?? 'file', ...(card.tint && { tint: card.tint }) },
      };
    case 'person':
      return {
        detail: card.email,
        media: { person: { name: card.name, photo: card.photo, seed: card.seed } },
      };
    case 'message':
      return { detail: card.from, media: { icon: 'envelope' } };
    case 'event': {
      const start = new Date(card.start);
      return {
        detail: Number.isNaN(start.getTime())
          ? undefined
          : start.toLocaleDateString(locale, { dateStyle: 'medium' }),
        media: { icon: 'calendar' },
      };
    }
    case 'file':
      return { media: card.preview ? { image: card.preview } : { icon: 'file' } };
    case 'note':
      return { detail: card.excerpt, media: { icon: 'note' } };
    default:
      return { media: { icon: 'file' } };
  }
}

/** An entity as a row, drawn by its type's view. */
export function entityRow(
  definition: EntityTypeDefinition,
  entity: Entity,
  locale: string,
  provider: ProviderSummary,
) {
  const card = entityCard(definition, entity, locale, provider);
  const title =
    card.shape === 'message'
      ? card.subject
      : card.shape === 'person' || card.shape === 'file'
        ? card.name
        : card.title;
  return { title, ...partsOf(card, locale) };
}
