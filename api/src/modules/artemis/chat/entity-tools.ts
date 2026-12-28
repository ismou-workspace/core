import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { ThingRefSchema, TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { PageActionNameSchema } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { artemisTool } from './artemis-tool';

/** The most entities `find_entities` answers at once. */
export const MAX_FOUND_ENTITIES = 25;

const TypeIdSchema = z
  .string()
  .min(3)
  .max(81)
  .describe('The type, as <entity_types> names it: `calendar.event`.');

const RefSchema = ThingRefSchema.describe(
  'The ref of the thing, from a tool’s result or an attachment.',
);

export const FindEntitiesInputSchema = z.object({
  type: TypeIdSchema,
  search: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Words to narrow the list (names, titles), as the providers search them.'),
  params: z
    .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/), z.string().max(200))
    .refine((params) => Object.keys(params).length <= 10, 'At most 10 parameters.')
    .refine((params) => !('search' in params), 'Give `search` on its own.')
    .default({})
    .describe(
      'Other parameters the providers take, passed on as they are: a calendar lists a range (`from`, `to`: ISO 8601 date-times) unless searched. A provider missing one says so in its error.',
    ),
  limit: z.number().int().min(1).max(MAX_FOUND_ENTITIES).default(10),
});

export type FindEntitiesInput = z.output<typeof FindEntitiesInputSchema>;

export const ReadEntityInputSchema = z.object({ ref: RefSchema });

export type ReadEntityInput = z.output<typeof ReadEntityInputSchema>;

export const OpenFileInputSchema = z.object({
  ref: RefSchema,
  into: z
    .enum(['context', 'computer'])
    .default('context')
    .describe(
      '`context` gives you a text file or a picture to read; `computer` downloads any file to the person’s computer.',
    ),
  path: z
    .string()
    .min(1)
    .max(1_000)
    .optional()
    .describe('With `computer`, where to save it (under `attachments/` when left out).'),
});

export type OpenFileInput = z.output<typeof OpenFileInputSchema>;

export const DescribeEntityTypeInputSchema = z.object({ type: TypeIdSchema });

export const PageActionInputSchema = z.object({
  action: PageActionNameSchema.describe('An action of the <page> block.'),
  input: z
    .record(z.string(), z.unknown())
    .default({})
    .describe('Its input, following its schema in the <page> block.'),
});

export type PageActionInput = z.output<typeof PageActionInputSchema>;

/**
 * The tools reading the person's things through the core (their calendar's events, their drive's
 * files, their contacts…), and acting on the page they write from. Writing is the types' own tools.
 */
export function entityTools({ sandbox }: { sandbox: boolean }): Tool[] {
  return [
    artemisTool(
      TOOL_NAMES.findEntities,
      'Finds the person’s things of a type, across the apps providing it: each with its ref, its title, the app keeping it and its data (cut when long). Says which apps could not answer.',
      FindEntitiesInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.readEntity,
      'Reads one thing whole (its data cut past a size, saying so), with the ref of what holds it.',
      ReadEntityInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.openFile,
      'Reads what a thing that is a file holds (a drive’s document, spreadsheet or picture: its type “may be files” in <entity_types>), 25 MB at most.',
      // Without a computer, no file moves to one.
      sandbox ? OpenFileInputSchema : OpenFileInputSchema.omit({ into: true, path: true }),
    ),
    artemisTool(
      TOOL_NAMES.describeEntityType,
      'Describes a type: the JSON Schema of its data, the parameters its list takes, its kinds, its tools and its providers.',
      DescribeEntityTypeInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.pageAction,
      'Runs an action of the page the person writes from (the <page> block lists them): it changes what the page shows, never data. Answers what the page said.',
      PageActionInputSchema,
    ),
  ];
}
