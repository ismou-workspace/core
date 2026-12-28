import { THING_LINK_SCHEME } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';

const LINK = new RegExp(
  `\\]\\(${THING_LINK_SCHEME}(t[0-9a-f]{10})(?:\\?start=([^)\\s]+))?\\)`,
  'g',
);

const StartSchema = z.iso.datetime({ offset: true });

export interface ThingLink {
  ref: string;
  occurrence: string | null;
}

/** What tells one card from another: the thing, and which occurrence of it. */
export const cardKeyOf = ({ ref, occurrence }: ThingLink) =>
  occurrence ? `${ref}@${occurrence}` : ref;

/** The links to things a Markdown text holds, the finished ones only. */
export function thingLinksIn(text: string): ThingLink[] {
  return [...text.matchAll(LINK)].map(([, ref = '', start]) => ({
    ref,
    occurrence: StartSchema.safeParse(start).success ? (start as string) : null,
  }));
}
