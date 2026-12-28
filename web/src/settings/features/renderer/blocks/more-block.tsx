import type { SettingsBlock } from '@ismou-workspace/contracts';
import { More } from '@ismou-workspace/ui';
import { Blocks } from './blocks';

export function MoreBlock({ block }: { block: Extract<SettingsBlock, { block: 'more' }> }) {
  return (
    <More label={block.label} className="px-7">
      <Blocks blocks={block.blocks} />
    </More>
  );
}
