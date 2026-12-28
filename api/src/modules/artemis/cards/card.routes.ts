import {
  ARTEMIS_API_PATHS,
  type AttachableTypes,
  type Cards,
  CardsInputSchema,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { ArtemisPlatform as Platform } from '../platform';
import type { CardService } from './card.service';

export interface CardRoutesOptions {
  cardService: CardService;
  requirePermissions: Platform['requirePermissions'];
}

/** The things answers show, read again, and the types a message may attach. */
export function createCardRoutes({ cardService, requirePermissions }: CardRoutesOptions) {
  return new Hono()
    .post(
      ARTEMIS_API_PATHS.cards,
      requirePermissions(),
      validate('json', CardsInputSchema),
      async (context) => {
        const cards = await cardService.read(
          context.get('current').account.id,
          context.req.valid('json').cards,
        );
        return context.json({ cards } satisfies Cards);
      },
    )
    .get(ARTEMIS_API_PATHS.entityTypes, requirePermissions(), async (context) => {
      const types = await cardService.attachableTypes(context.get('current').account.id);
      return context.json({ types } satisfies AttachableTypes);
    });
}
