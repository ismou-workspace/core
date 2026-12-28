import { z } from 'zod';

/** The longest file of the assistant's memory, in characters. */
export const MAX_MEMORY_FILE_LENGTH = 100_000;

/** The most files the assistant's memory of an account holds. */
export const MAX_MEMORY_FILES = 500;

/**
 * The file of memory that says who the person is and how they like answers: the system context
 * gives it whole, again each time it changes; the others are read when they help.
 */
export const MEMORY_PROFILE_FILE = 'profile.md';

/**
 * The file of memory that holds the assistant's persona for the account: who it is and how it
 * answers. It starts as the default persona. Given whole in the system context, like the profile.
 */
export const MEMORY_PERSONA_FILE = 'persona.md';

/** A file of memory's name: one name, no folder. */
export const MemoryFileNameSchema = z
  .string()
  .normalize()
  .regex(/^[\p{L}\p{N}_][\p{L}\p{N}._-]{0,99}$/u);

/**
 * A file of the assistant's memory of an account: the assistant writes there what it learns of the
 * person, with its memory tools.
 */
export const MemoryFileSchema = z.object({
  name: z.string(),
  /** How many times it was written. */
  revision: z.number().int().positive(),
  /** In characters. */
  size: z.number().int().nonnegative(),
  updatedAt: z.iso.datetime(),
});

export type MemoryFile = z.infer<typeof MemoryFileSchema>;

export const MemoryFileContentSchema = MemoryFileSchema.extend({ content: z.string() });

export type MemoryFileContent = z.infer<typeof MemoryFileContentSchema>;
