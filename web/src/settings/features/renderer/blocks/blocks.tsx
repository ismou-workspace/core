import { type SettingsBlock, settingsWhenHolds } from '@ismou-workspace/contracts';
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
