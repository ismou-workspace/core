import type { SettingsBlock, SettingsRecord, StatusTone } from '@ismou-workspace/contracts';
import { Button, CopyLine, CopyRecord, type RecordState, Surface } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../../../translations';

const STATES: Record<StatusTone, RecordState> = {
  success: 'inPlace',
  info: 'inPlace',
  neutral: 'inPlace',
  warning: 'improve',
  danger: 'wrong',
};

function RecordLine({ record }: { record: SettingsRecord }) {
  if (record.status) {
    return (
      <CopyRecord
        record={{
          id: record.id,
          title: record.purpose,
          state: STATES[record.status.tone],
          stateLabel: record.status.label,
          parts: record.parts.map(({ name, value }) => ({ label: name, value })),
          ...(record.note && { found: { value: record.note } }),
        }}
      />
    );
  }
  return (
    <div className="px-5 pt-2 pb-3">
      <b className="block py-2 font-medium">{record.purpose}</b>
      {record.parts.map((part) => (
        <div key={part.name}>
          <span className="text-grey text-small">{part.name}</span>
          <CopyLine label={part.name} value={part.value} />
        </div>
      ))}
      {record.note && <p className="text-small">{record.note}</p>}
    </div>
  );
}

export function RecordsBlock({ block }: { block: Extract<SettingsBlock, { block: 'records' }> }) {
  const t = useMessages().renderer;
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-2">
      {block.title && <h3 className="px-7 font-medium">{block.title}</h3>}
      <Surface padding="rows">
        {block.records.map((record) => (
          <RecordLine key={record.id} record={record} />
        ))}
      </Surface>
      {block.copyAll !== undefined && (
        <Button
          className="justify-self-start"
          onClick={() =>
            void navigator.clipboard.writeText(block.copyAll ?? '').then(() => setCopied(true))
          }
        >
          {copied ? t.copied : t.copyAll}
        </Button>
      )}
    </div>
  );
}
