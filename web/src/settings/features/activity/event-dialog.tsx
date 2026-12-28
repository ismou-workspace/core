import type { ActivityEvent } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, CodeBlock, Dialog, Facts, More } from '@ismou-workspace/ui';
import { useMessages } from '../../../translations';
import type { Filters } from './filters';
import { useEventWords } from './words';

export function EventDialog({
  event,
  onClose,
  onFilter,
}: {
  event: ActivityEvent;
  onClose: () => void;
  onFilter: (next: Filters) => void;
}) {
  const t = useMessages().activity;
  const words = useEventWords();
  const locale = useLocale();
  const only = (label: string, next: Filters) => (
    <Button
      size="small"
      onClick={() => {
        onClose();
        onFilter(next);
      }}
    >
      {label}
    </Button>
  );
  return (
    <Dialog
      open
      onClose={onClose}
      title={words.action(event.action)}
      actions={
        <Button variant="ink" onClick={onClose}>
          {t.close}
        </Button>
      }
    >
      <Facts
        facts={[
          { id: 'who', name: t.who, value: words.who(event) },
          { id: 'where', name: t.where, value: words.where(event) },
          {
            id: 'when',
            name: t.when,
            value: new Intl.DateTimeFormat(locale, {
              dateStyle: 'long',
              timeStyle: 'medium',
            }).format(new Date(event.occurredAt)),
          },
        ]}
      />
      <More label={t.raw}>
        <CodeBlock code={JSON.stringify(event, null, 2)} />
      </More>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-grey text-small">{t.showOnly}</span>
        {only(t.thisAction, { action: event.action })}
        {event.accountId && only(t.thisPerson, { account: event.accountId })}
        {only(t.thisApp, { app: event.appId ?? 'core', via: undefined })}
      </div>
    </Dialog>
  );
}
