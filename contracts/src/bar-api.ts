import {
  AppIdSchema,
  CommandSuitSchema,
  EntitySchema,
  EntityTypeDefinitionSchema,
  EntityTypeIdSchema,
  ProviderSummarySchema,
} from '@ismou-workspace/contracts';
import { z } from 'zod';

/* What the core's bar asks the core: the search of everything, and the commands. */

export const BAR_API_PATHS = {
  /** GET `SearchQuery` → `application/x-ndjson`, one `SearchChunk` per line. */
  search: '/api/search',
  /** GET `?locale=` → `BarCommandList`. */
  commands: '/api/commands',
} as const;

export const SearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
  /** The host app: its groups come first. */
  app: AppIdSchema.optional(),
  /** One type only. */
  type: EntityTypeIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(5),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

const SearchGroupSchema = z.object({
  type: EntityTypeIdSchema,
  app: z.object({
    id: AppIdSchema,
    name: z.string(),
    iconUrl: z.url(),
    /** The app's search page with the text in it; `null` without one. */
    searchUrl: z.url().nullable(),
  }),
  providers: z.array(AppIdSchema),
});

/** One line of the answer. */
export const SearchChunkSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('start'),
    /** Their views draw the results. */
    types: z.array(EntityTypeDefinitionSchema),
    groups: z.array(SearchGroupSchema),
  }),
  z.object({
    kind: z.literal('results'),
    type: EntityTypeIdSchema,
    provider: ProviderSummarySchema,
    entities: z.array(EntitySchema),
    more: z.boolean(),
  }),
  z.object({
    kind: z.literal('failed'),
    type: EntityTypeIdSchema,
    providerId: AppIdSchema,
    reason: z.enum(['timeout', 'error']),
  }),
  z.object({ kind: z.literal('end') }),
]);
export type SearchChunk = z.infer<typeof SearchChunkSchema>;

export const BarCommandSchema = z.object({
  /** `<app id>:<command id>`. */
  id: z.string(),
  app: z.object({ id: z.string(), name: z.string(), iconUrl: z.url() }),
  icon: z.string(),
  label: z.string(),
  keywords: z.array(z.string()),
  shortcut: z.string().optional(),
  accepts: z.literal('text').optional(),
  /** With `accepts`: offered first when what was typed looks like this. */
  suits: CommandSuitSchema.optional(),
  run: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('open'), url: z.url() }),
    z.object({
      kind: z.literal('core'),
      action: z.enum(['toggle-compact-rows', 'shortcuts', 'sign-out']),
    }),
  ]),
});
export type BarCommand = z.infer<typeof BarCommandSchema>;

export const BarCommandListSchema = z.object({ commands: z.array(BarCommandSchema) });
export type BarCommandList = z.infer<typeof BarCommandListSchema>;
