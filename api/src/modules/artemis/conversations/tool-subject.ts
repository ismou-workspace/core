import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';

/** What `PartTimingSchema.subject` holds at most. */
const MAX_SUBJECT_LENGTH = 200;

/** The fields of an input that say what a tool is about, the most telling first. */
const SUBJECT_FIELDS = ['query', 'search', 'title', 'subject', 'name', 'path', 'file', 'url'];

const baseName = (path: string) => path.split('/').filter(Boolean).at(-1) ?? path;

function words(field: string, value: string): string {
  if (field === 'path' || field === 'file') return baseName(value);
  return field === 'url' ? (URL.parse(value)?.host ?? value) : value;
}

/**
 * What a tool is about, in the words of its own input: what it searches, the page or file it
 * reaches, the title of what it writes. Nothing when the input names none (a ref says nothing to
 * a person), and nothing for what she says or does with the conversation itself.
 */
export function toolSubject(tool: string, input: Record<string, unknown>): string | undefined {
  if (tool === TOOL_NAMES.sendMessage || tool === TOOL_NAMES.react) return undefined;
  for (const field of SUBJECT_FIELDS) {
    const value = input[field];
    if (typeof value !== 'string' || !value.trim()) continue;
    return words(field, value.trim()).replace(/\s+/g, ' ').slice(0, MAX_SUBJECT_LENGTH);
  }
  return undefined;
}
