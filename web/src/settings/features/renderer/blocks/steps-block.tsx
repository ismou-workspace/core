import type { SettingsBlock } from '@ismou-workspace/contracts';
import { Steps, Surface } from '@ismou-workspace/ui';

export function StepsBlock({ block }: { block: Extract<SettingsBlock, { block: 'steps' }> }) {
  return (
    <div className="grid gap-2">
      {block.title && <h3 className="px-7 font-medium">{block.title}</h3>}
      <Surface padding="rows">
        <Steps
          steps={block.steps.map((step, index) => ({
            id: `${index}-${step.label}`,
            label: step.label,
            state: step.state === 'to-come' ? 'todo' : step.state,
          }))}
        />
      </Surface>
    </div>
  );
}
