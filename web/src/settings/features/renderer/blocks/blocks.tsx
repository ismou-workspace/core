import { type SettingsBlock, settingsWhenHolds } from '@ismou-workspace/contracts';
import { SettingColumns } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';
import { useRenderer } from '../renderer-context';
import { CustomBlock } from './custom-block';
import { ListBlock } from './list-block';
import { MeterBlock } from './meter-block';
import { MoreBlock } from './more-block';
import { NoticeBlock } from './notice-block';
import { RecordsBlock } from './records-block';
import { SectionBlock } from './section-block';
import { StepsBlock } from './steps-block';
import { TableBlock } from './table-block';
import { TextBlock } from './text-block';
import { UnsupportedBlock } from './unsupported-block';
import { ViewsBlock } from './views-block';

function Block({ block }: { block: SettingsBlock }) {
  switch (block.block) {
    case 'section':
      return <SectionBlock block={block} />;
    case 'list':
      return <ListBlock block={block} />;
    case 'notice':
      return <NoticeBlock block={block} />;
    case 'records':
      return <RecordsBlock block={block} />;
    case 'steps':
      return <StepsBlock block={block} />;
    case 'meter':
      return <MeterBlock block={block} />;
    case 'table':
      return <TableBlock block={block} />;
    case 'text':
      return <TextBlock block={block} />;
    case 'views':
      return <ViewsBlock block={block} />;
    case 'more':
      return <MoreBlock block={block} />;
    case 'custom':
      return <CustomBlock block={block} />;
    case 'unsupported':
      return <UnsupportedBlock />;
  }
}

/** The blocks that show, their conditions read on the values as they stand. */
export function Blocks({ blocks }: { blocks: SettingsBlock[] }) {
  const { values } = useRenderer();
  return (
    <div className="grid grid-cols-1 gap-7">
      {blocks.map((block, index) =>
        'when' in block && !settingsWhenHolds(block.when, values) ? null : (
          <Block key={`${block.block}-${'id' in block ? block.id : index}`} block={block} />
        ),
      )}
    </div>
  );
}

/** Notices and text read across the page: they stand above the groups, one column wide. */
const isAbove = (block: SettingsBlock) => block.block === 'notice' || block.block === 'text';

/**
 * A page's blocks: its notices and text first, then every other block as a group, in columns from
 * 1101 px (`SettingColumns`), one column of 680 otherwise. `after` is one more group of the page,
 * drawn by the page itself, among the others and in their columns.
 */
export function PageBlocks({ blocks, after }: { blocks: SettingsBlock[]; after?: ReactNode }) {
  const { values } = useRenderer();
  const shown = blocks
    .map((block, index) => ({ block, key: `${block.block}-${'id' in block ? block.id : index}` }))
    .filter(({ block }) => !('when' in block) || settingsWhenHolds(block.when, values));
  const above = shown.filter(({ block }) => isAbove(block));
  const groups = shown.filter(({ block }) => !isAbove(block));
  return (
    <>
      {above.length > 0 && (
        <SettingColumns>
          <div className="grid gap-7">
            {above.map(({ block, key }) => (
              <Block key={key} block={block} />
            ))}
          </div>
        </SettingColumns>
      )}
      {(groups.length > 0 || after) && (
        <SettingColumns>
          {groups.map(({ block, key }) => (
            <Block key={key} block={block} />
          ))}
          {after}
        </SettingColumns>
      )}
    </>
  );
}
