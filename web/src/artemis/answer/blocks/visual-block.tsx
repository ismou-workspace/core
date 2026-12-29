import {
  ImageGroupBlockSchema,
  ProductGroupBlockSchema,
  SpecSheetBlockSchema,
  type TrendChartBlock,
  TrendChartBlockSchema,
  VISUAL_LANGUAGES,
} from '@ismou-workspace/artemis-contracts';
import {
  ChartAnswer,
  CodeAnswer,
  DiagramAnswer,
  FactCard,
  RichBlock,
} from '@ismou-workspace/ui/rich';
import type * as React from 'react';
import type { z } from 'zod';
import { useAnswerMessages } from '../translations';
import { type Fence, fenceOf } from './fence';
import { ImagesBlock } from './images-block';
import { ProductsBlock } from './products-block';

function chart(block: TrendChartBlock, flat: boolean) {
  const rising = block.trend === 'up';
  return (
    <ChartAnswer
      flat={flat}
      label={block.label}
      value={block.value}
      {...(block.delta && {
        trend: {
          text: block.delta,
          rising,
          good: block.trend !== 'flat' && rising === (block.upIsGood ?? true),
        },
      })}
      shape={block.variant === 'bars' ? 'bars' : 'line'}
      points={block.points.map((value, index) => ({
        label: block.labels?.[index] ?? String(index + 1),
        value,
        text: block.unit ? `${value} ${block.unit}` : String(value),
      }))}
    />
  );
}

/** The block as its JSON says, or its source when it says something else. */
function drawn<Schema extends z.ZodType>(
  { body, language }: Fence,
  schema: Schema,
  render: (block: z.output<Schema>) => React.ReactNode,
  flat: boolean,
) {
  try {
    const parsed = schema.safeParse(JSON.parse(body));
    if (parsed.success) return render(parsed.data);
  } catch {
    // Not JSON: shown as written.
  }
  return <CodeAnswer code={body} language={language} flat={flat} />;
}

/** A node's `@{ … }` metadata, strings included. */
const NODE_DATA = /@\{(?:"(?:\\.|[^"\\])*"|'[^']*'|[^}"'])*\}/g;

/**
 * A diagram with nothing that fetches: image shapes and pictures in labels would tell another site
 * who reads the answer. A `\` in node data could spell `img` unseen: it goes too.
 */
export function safeDiagram(source: string): string {
  return source
    .replace(NODE_DATA, (data) => (/img|\\/i.test(data) ? '' : data))
    .replace(/<img\b/gi, '<x-img')
    .replace(/!+\[/g, '[');
}

/**
 * A block the model wrote for the client to draw: waiting from its opening fence until it is
 * whole (`complete`). Choices are drawn under the answer, not here. `flat`: it stands in a bubble,
 * which is its surface.
 */
export function VisualBlock({
  markdown,
  complete,
  flat = false,
}: {
  markdown: string;
  complete: boolean;
  flat?: boolean;
}) {
  const t = useAnswerMessages();
  const fence = fenceOf(markdown);
  const { language } = fence;
  if (language === VISUAL_LANGUAGES.choices) return null;
  if (language === VISUAL_LANGUAGES.diagram) {
    return <DiagramAnswer source={safeDiagram(fence.body)} pending={!complete} flat={flat} />;
  }
  if (!complete) {
    const images = language === VISUAL_LANGUAGES.images || language === VISUAL_LANGUAGES.products;
    return <RichBlock coming={images ? t.findingImages : t.drawingChart} />;
  }
  switch (language) {
    case VISUAL_LANGUAGES.images:
      return drawn(fence, ImageGroupBlockSchema, (block) => <ImagesBlock block={block} />, flat);
    case VISUAL_LANGUAGES.products:
      return drawn(
        fence,
        ProductGroupBlockSchema,
        (block) => <ProductsBlock block={block} />,
        flat,
      );
    case VISUAL_LANGUAGES.specs:
      return drawn(
        fence,
        SpecSheetBlockSchema,
        (block) => (
          <FactCard
            title={block.title}
            {...(block.subtitle && { detail: block.subtitle })}
            facts={block.rows.map(({ label, value, emphasis }) => ({
              label,
              value,
              strong: emphasis ?? false,
            }))}
          />
        ),
        flat,
      );
    case VISUAL_LANGUAGES.chart:
      return drawn(fence, TrendChartBlockSchema, (block) => chart(block, flat), flat);
    default:
      return <CodeAnswer code={fence.body} language={language} flat={flat} />;
  }
}
