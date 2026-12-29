import type { ConversationFile, EntityCardData, Source } from '@ismou-workspace/artemis-contracts';
import type { AnswerPart } from '@ismou-workspace/artemis-contracts/client';
import { fileContentUrl } from '@ismou-workspace/artemis-contracts/client';
import { CodeAnswer, ImageAnswer, RichText, TableAnswer } from '@ismou-workspace/ui/rich';
import { fileReferencesOf, linkedFile, prepareMarkdown } from './answer-markdown';
import { fenceOf } from './blocks/fence';
import { VisualBlock } from './blocks/visual-block';
import { CardGroup } from './card-group';
import { FileRows } from './file-rows';

/** What the answer's parts are drawn from, gathered once for the message. */
export interface AnswerContext {
  running: boolean;
  sources: ReadonlyMap<string, Source>;
  files: ReadonlyMap<string, ConversationFile>;
  cards: readonly EntityCardData[];
  onNavigate?: ((url: string) => void) | undefined;
}

const PICTURE = /^!\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)\)$/;

/**
 * One idea of an answer: a paragraph, cards, or a block. `flat`: the idea stands in a bubble, which
 * is its surface, so a table, a chart, a diagram or code draws none of its own.
 */
export function AnswerPartView({
  part,
  context,
  flat = false,
}: {
  part: AnswerPart;
  context: AnswerContext;
  flat?: boolean;
}) {
  const { running, sources, files, cards, onNavigate } = context;
  if (part.kind === 'cards') {
    const drawn = part.cards.flatMap(({ data }) => (data ? [data] : []));
    const written = part.cards.filter(({ data }) => !data);
    return (
      <>
        {written.map((card) => (
          <p key={card.key}>{card.title}</p>
        ))}
        {drawn.length > 0 && <CardGroup cards={drawn} onOpen={onNavigate} />}
      </>
    );
  }
  if (part.kind === 'block') {
    if (part.block === 'picture') {
      const [, label = '', url = ''] = PICTURE.exec(part.markdown) ?? [];
      const file = linkedFile(url, files);
      if (!file) return null;
      return (
        <ImageAnswer
          images={[
            {
              id: file.id,
              src: fileContentUrl(file.id),
              alt: label || file.name,
              contentType: file.contentType,
              download: fileContentUrl(file.id),
            },
          ]}
        />
      );
    }
    // A fence the answer stopped in the middle of is dropped.
    if (part.block !== 'table' && !running && !fenceOf(part.markdown).closed) return null;
    if (part.block === 'visual' || part.block === 'card') {
      return <VisualBlock markdown={part.markdown} complete={part.complete} flat={flat} />;
    }
    // A code block is its own fence: its body is code, not Markdown to rewrite.
    if (part.block === 'code') {
      const fence = fenceOf(part.markdown);
      return <CodeAnswer code={fence.body} language={fence.language || undefined} flat={flat} />;
    }
  }
  const references = part.kind === 'text' ? fileReferencesOf(part.markdown, files) : undefined;
  if (references) return <FileRows files={references} />;
  const shown = prepareMarkdown(part.markdown, { sources, files, cards });
  const text = <RichText sources={shown.sources}>{shown.markdown}</RichText>;
  if (part.kind === 'block' && part.block === 'table') {
    return <TableAnswer flat={flat}>{text}</TableAnswer>;
  }
  return part.kind === 'block' ? text : <div className="max-w-130 min-w-0">{text}</div>;
}
