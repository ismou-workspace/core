import type { AnswerPart } from '@ismou-workspace/artemis-contracts/client';
import { Bubble, type MenuItem } from '@ismou-workspace/ui';
import { memo } from 'react';
import { type AnswerContext, AnswerPartView } from '../../answer/answer-part';

export interface AnswerIdeaProps {
  part: AnswerPart;
  context: AnswerContext;
  menu: () => MenuItem[];
  /** What the menu offers: the bubble is drawn again when it changes. */
  offers: string;
}

/** A text, a table, code or a visual stands in a bubble; cards and pictures stand on their own. */
const inBubble = (part: AnswerPart) =>
  part.kind === 'text' ||
  (part.kind === 'block' && part.block !== 'picture' && part.block !== 'card');

const same = (before: AnswerIdeaProps, after: AnswerIdeaProps) =>
  before.offers === after.offers &&
  before.context.running === after.context.running &&
  before.context.sources.size === after.context.sources.size &&
  before.context.files.size === after.context.files.size &&
  before.context.cards.length === after.context.cards.length &&
  JSON.stringify(before.part) === JSON.stringify(after.part);

/** One idea of an answer, drawn again only when it changes. */
export const AnswerIdea = memo(function AnswerIdea({ part, context, menu }: AnswerIdeaProps) {
  const bubbled = inBubble(part);
  const drawn = <AnswerPartView part={part} context={context} flat={bubbled} />;
  if (!bubbled) return <div className="w-full max-w-115">{drawn}</div>;
  return (
    <Bubble from="her" rich={part.kind === 'block'} actions={menu()}>
      {drawn}
    </Bubble>
  );
}, same);
