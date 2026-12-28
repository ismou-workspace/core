import { EntityCardSchema, EntityPointerSchema, EntityRefSchema } from '@ismou-workspace/contracts';
import { z } from 'zod';

/*
 * How answers show the person's things: a Markdown link to a ref, which the server turns into a
 * card drawn by the thing's type.
 */

/** How an answer names a thing: `[The treehouse](thing:t3f9a2c1b7e)`. */
export const THING_LINK_SCHEME = 'thing:';

/** `t` and ten hexadecimal characters: a hash of the thing's type, provider, owner and id. */
export const ThingRefSchema = z.string().regex(/^t[0-9a-f]{10}$/);

export const CARD_STATES = ['here', 'gone', 'no-access', 'unreachable'] as const;

export type CardState = (typeof CARD_STATES)[number];

const OccurrenceSchema = z.iso.datetime({ offset: true }).nullable();

export const EntityCardDataSchema = z.object({
  ref: ThingRefSchema,
  /** The start of one occurrence of a repeated event; `null` for the thing itself. */
  occurrence: OccurrenceSchema,
  entity: EntityRefSchema,
  via: EntityPointerSchema.nullable(),
  providerName: z.string(),
  card: EntityCardSchema,
  /** Where it opens; `null` when its provider has no page for it. */
  url: z.string().nullable(),
  state: z.enum(CARD_STATES),
});

export type EntityCardData = z.infer<typeof EntityCardDataSchema>;

export const CardsInputSchema = z.object({
  cards: z
    .array(z.object({ ref: ThingRefSchema, occurrence: OccurrenceSchema }))
    .min(1)
    .max(50),
});

export type CardsInput = z.infer<typeof CardsInputSchema>;

export const CardsSchema = z.object({ cards: z.array(EntityCardDataSchema) });

export type Cards = z.infer<typeof CardsSchema>;

/** The types the attach menu offers, each with the app providing it. */
export const AttachableTypesSchema = z.object({
  types: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      plural: z.string(),
      appId: z.string(),
      appName: z.string(),
      iconUrl: z.string().nullable(),
      shape: z.string(),
      /** Its entities may be files. */
      files: z.boolean(),
    }),
  ),
});

export type AttachableTypes = z.infer<typeof AttachableTypesSchema>;
