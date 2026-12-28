import type { ConversationCompaction } from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, ContextGauge, Dialog } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useArtemisMessages } from '../../translations';

export interface ContextUsageProps {
  compaction: ConversationCompaction;
  onSummaries: () => void;
}

/** Developer mode: how full the conversation's context is, and what fills it. */
export function ContextUsage({ compaction, onSummaries }: ContextUsageProps) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const { budget, status, spans } = compaction;
  const number = new Intl.NumberFormat(locale).format;
  const percent = Math.min(100, Math.round((budget.tokens / budget.triggerTokens) * 100));
  const rows = [
    [t.recent, number(budget.turnTokens)],
    [t.memoryTokens, number(budget.summaryTokens)],
    [t.overhead, number(budget.overheadTokens)],
    [t.next, t.turns(budget.turns)],
    [t.done, t.turns(budget.compactedTurns)],
  ];

  return (
    <>
      <ContextGauge
        value={percent}
        paused={status === 'paused'}
        onPress={() => setOpen(true)}
        className="shrink-0 self-center phone:scale-75"
      />
      {open && (
        <Dialog
          open
          onClose={() => setOpen(false)}
          title={t.usage}
          actions={
            <>
              <Button onClick={() => setOpen(false)}>{t.close}</Button>
              <Button
                variant="ink"
                onClick={() => {
                  setOpen(false);
                  onSummaries();
                }}
              >
                {t.viewSummaries}
              </Button>
            </>
          }
        >
          <p className="font-medium text-title">
            {t.ofTokens(number(budget.tokens), number(budget.triggerTokens))}
          </p>
          <dl className="grid gap-1">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-grey">{label}</dt>
                <dd className="tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {status === 'compacting' && <p className="text-grey">{t.summarising}</p>}
          {status === 'paused' && (
            <div>
              <p className="font-medium">{t.paused}</p>
              <p className="text-grey">{t.pausedText}</p>
            </div>
          )}
          {spans.length === 0 && <p className="text-grey">{t.noSummaries}</p>}
        </Dialog>
      )}
    </>
  );
}
