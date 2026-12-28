import type { CompactionGroup } from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, Dialog, Segments } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useArtemisMessages } from '../../translations';

type Tab = 'overview' | 'summary' | 'details';

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-grey">{label}</dt>
      <dd className="min-w-0 text-right">{value}</dd>
    </div>
  );
}

export interface SummariesDialogProps {
  /** Oldest first. */
  spans: readonly CompactionGroup[];
  /** The one shown first; the latest without one. */
  initial?: string | undefined;
  onClose: () => void;
}

/** The turns summarised: their facts, their summary, and what each tool did. */
export function SummariesDialog({ spans, initial, onClose }: SummariesDialogProps) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const [chosen, setChosen] = useState(initial);
  const [tab, setTab] = useState<Tab>('overview');
  const span = spans.find(({ id }) => id === chosen) ?? spans.at(-1);
  const numbers = new Intl.NumberFormat(locale);

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={t.viewSummaries}
      actions={<Button onClick={onClose}>{t.close}</Button>}
    >
      {!span ? (
        <div className="grid gap-1 py-4 text-center">
          <p className="font-medium">{t.noSummaries}</p>
          <p className="text-grey">{t.noSummariesText}</p>
        </div>
      ) : (
        <div className="grid min-w-0 gap-3">
          {spans.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {spans.map(({ id, firstTurn, lastTurn }) => (
                <Button
                  key={id}
                  variant={id === span.id ? 'ink' : 'mist'}
                  aria-pressed={id === span.id}
                  onClick={() => setChosen(id)}
                >
                  {t.pill(firstTurn, lastTurn)}
                </Button>
              ))}
            </div>
          )}
          <Segments<Tab>
            label={t.viewSummaries}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'overview', label: t.overview },
              { value: 'summary', label: t.summary },
              { value: 'details', label: t.details },
            ]}
          />
          <div className="max-h-96 overflow-y-auto">
            {tab === 'overview' && (
              <dl className="grid gap-1">
                <Fact label={t.turnsLabel} value={`${span.firstTurn} – ${span.lastTurn}`} />
                <Fact label={t.model} value={span.model} />
                <Fact
                  label={t.tokens}
                  value={t.tokensIn(
                    numbers.format(span.inputTokens),
                    numbers.format(span.outputTokens),
                  )}
                />
                <Fact label={t.keywords} value={span.keywords.join(', ')} />
                <p className="pt-2">{span.small}</p>
              </dl>
            )}
            {tab === 'summary' && <p className="whitespace-pre-wrap">{span.detailed}</p>}
            {tab === 'details' &&
              (span.ledger.length === 0 ? (
                <p className="text-grey">{t.noTools}</p>
              ) : (
                <ul className="grid gap-2">
                  {span.ledger.map((entry, index) => (
                    <li key={index}>
                      <b className="font-medium">{`${entry.turn} · ${entry.tool}`}</b>
                      <p className="break-words text-grey text-small">{`${entry.input} → ${entry.outcome}`}</p>
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        </div>
      )}
    </Dialog>
  );
}
