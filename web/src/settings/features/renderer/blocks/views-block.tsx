import type { SettingsBlock } from '@ismou-workspace/contracts';
import { Segments } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../../../translations';
import { Blocks } from './blocks';

export function ViewsBlock({ block }: { block: Extract<SettingsBlock, { block: 'views' }> }) {
  const t = useMessages().renderer;
  const [shown, setShown] = useState('0');
  return (
    <div className="grid grid-cols-1 gap-4">
      <Segments
        label={t.views}
        options={block.views.map((view, index) => ({ value: String(index), label: view.label }))}
        value={shown}
        onChange={setShown}
      />
      <Blocks blocks={block.views[Number(shown)]?.blocks ?? []} />
    </div>
  );
}
