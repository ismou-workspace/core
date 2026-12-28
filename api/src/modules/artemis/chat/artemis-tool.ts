import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { z } from 'zod';

/** A tool of Artemis's, its input described by `schema`. */
export function artemisTool(name: string, description: string, schema: z.ZodType): Tool {
  const { $schema: _, ...inputSchema } = z.toJSONSchema(schema, { io: 'input' });
  return { name, description, input_schema: { ...inputSchema, type: 'object' } };
}
