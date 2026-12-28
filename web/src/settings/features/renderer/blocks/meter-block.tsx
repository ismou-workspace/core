import type { SettingsBlock } from '@ismou-workspace/contracts';
import { Progress, Surface } from '@ismou-workspace/ui';

export function MeterBlock({ block }: { block: Extract<SettingsBlock, { block: 'meter' }> }) {
  return (
    <Surface>
      <div className="grid gap-2">
        <div className="flex flex-wrap justify-between gap-2">
          <b className="font-medium">{block.label}</b>
          <span className="text-grey">{block.text}</span>
        </div>
        <Progress label={block.label} value={(block.value / block.max) * 100} />
      </div>
    </Surface>
  );
}
