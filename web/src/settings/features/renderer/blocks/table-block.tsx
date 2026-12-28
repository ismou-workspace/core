import type { SettingsBlock } from '@ismou-workspace/contracts';
import { Surface, Table } from '@ismou-workspace/ui';
import { useMessages } from '../../../../translations';

export function TableBlock({ block }: { block: Extract<SettingsBlock, { block: 'table' }> }) {
  const t = useMessages().renderer;
  return (
    <div className="grid gap-2">
      {block.title && <h3 className="px-7 font-medium">{block.title}</h3>}
      <Surface>
        <Table
          label={block.title ?? t.table}
          columns={block.columns.map(({ label }) => label)}
          rows={block.rows.map(([name, ...cells], index) => ({
            id: `${index}-${name}`,
            name,
            cells,
          }))}
        />
      </Surface>
    </div>
  );
}
