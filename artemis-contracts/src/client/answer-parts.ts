import { type EntityCardData, THING_LINK_SCHEME } from '../index.ts';
import { answerBubbles, type BlockKind } from './answer-bubbles.ts';

/** A thing an answer shows as a card: `data` once the server drew it. */
export interface AnswerCard {
  /** The ref, `ref@occurrence` for one occurrence: the card's key. */
  key: string;
  ref: string;
  occurrence: string | null;
  /** What the answer calls it: shown alone when no card comes. */
  title: string;
  data: EntityCardData | null;
}

/**
 * One idea of an answer, in order: a paragraph (a link to a thing inside it is a chip), the cards
 * of a paragraph or list made of such links only, or a block (a visual, code, a table, a picture).
 * `complete` is false while it is being written.
 */
export type AnswerPart = { complete: boolean } & (
  | { kind: 'text'; markdown: string }
  | { kind: 'cards'; cards: AnswerCard[] }
  | { kind: 'block'; block: BlockKind; markdown: string }
);

const LINK = new RegExp(
  `^(?:(?:[-*+]|\\d+[.)])\\s+)?\\[((?:\\\\.|[^\\]\\\\])*)\\]\\(${THING_LINK_SCHEME}(t[0-9a-f]{10})(?:\\?start=([^)\\s]+))?\\)$`,
);

/** A link still being written at the end of a text: from its `[`. */
const OPEN_LINK = /\[(?:\\.|[^\]\\[])*(?:\](?:\([^)]*)?)?$/;

/** A list item whose text is not there yet. */
const EMPTY_ITEM = /\n?[ \t]*(?:[-*+]|\d+[.)])[ \t]*$/;

/** A card's key, as the server names its `data-card`. */
export const cardKeyOf = (ref: string, occurrence: string | null) =>
  occurrence ? `${ref}@${occurrence}` : ref;

/** The cards of a paragraph made of links to things only; none for any other. */
function cardsOf(
  markdown: string,
  cards: ReadonlyMap<string, EntityCardData>,
): AnswerCard[] | undefined {
  const found: AnswerCard[] = [];
  for (const line of markdown.split('\n')) {
    if (line.trim() === '') continue;
    const match = LINK.exec(line.trim());
    if (!match) return undefined;
    const [, title = '', ref = '', start] = match;
    const occurrence = start && !Number.isNaN(Date.parse(start)) ? start : null;
    const key = cardKeyOf(ref, occurrence);
    found.push({
      key,
      ref,
      occurrence,
      title: title.replace(/\\(.)/g, '$1'),
      data: cards.get(key) ?? null,
    });
  }
  return found.length > 0 ? found : undefined;
}

/**
 * An answer's Markdown, split into its paragraphs, cards and blocks. While it is written
 * (`running`), a link not finished yet is held back.
 */
export function answerParts(
  markdown: string,
  cards: readonly EntityCardData[],
  { running = false }: { running?: boolean } = {},
): AnswerPart[] {
  const byKey = new Map(cards.map((card) => [cardKeyOf(card.ref, card.occurrence), card]));
  const bubbles = answerBubbles(markdown);
  return bubbles.flatMap((bubble, index): AnswerPart[] => {
    const writing = running && index === bubbles.length - 1;
    const complete = bubble.kind === 'prose' ? !writing : !running || bubble.complete;
    if (bubble.kind === 'block') {
      return [{ kind: 'block', block: bubble.block, markdown: bubble.markdown, complete }];
    }
    const text = writing
      ? bubble.markdown.replace(OPEN_LINK, '').replace(EMPTY_ITEM, '').trimEnd()
      : bubble.markdown;
    if (text === '') return [];
    const found = cardsOf(text, byKey);
    if (found) return [{ kind: 'cards', cards: found, complete }];
    return [{ kind: 'text', markdown: text, complete }];
  });
}
