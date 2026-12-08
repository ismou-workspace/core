import type { ActivityEvent } from '@ismou-workspace/core-contracts';
import {
  Button,
  Code,
  CodeBlock,
  DescriptionItem,
  DescriptionList,
  SectionLabel,
  Sheet,
  SheetBody,
  SheetContent,
  SheetHeader,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { useTranslator } from '@ismou-workspace/web-kit';
import { FunnelIcon } from '@phosphor-icons/react';
import { useMessages } from '../../../translations';
import { ActivityAccount, ActivityAppMark, ActivityLevelBadge } from './activity-identity';
import { useActivityTime } from './activity-time';
import type { ActivityFilterName } from './use-activity-filters';

interface FilterButtonProps {
  label: string;
  onFilter: () => void;
}

/** Narrows the log to this value of the event. */
function FilterButton({ label, onFilter }: FilterButtonProps) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={onFilter}>
      <FunnelIcon />
    </Button>
  );
}

export interface ActivityEventSheetProps {
  event: ActivityEvent | undefined;
  onOpenChange: (open: boolean) => void;
  /** Narrows the log to a value of the event, and closes the sheet. */
  onFilter: (name: ActivityFilterName, value: string) => void;
}

/** Every field of one event, its details pretty-printed. */
export function ActivityEventSheet({ event, onOpenChange, onFilter }: ActivityEventSheetProps) {
  const translator = useTranslator();
  const t = useMessages().admin.logs.event;
  const time = useActivityTime();

  return (
    <Sheet open={event !== undefined} onOpenChange={onOpenChange}>
      <SheetContent>
        {event && (
          <>
            <SheetHeader
              title={translator.activityActionLabel(event.action)}
              description={<time dateTime={event.occurredAt}>{time.exact(event.occurredAt)}</time>}
            />
            <SheetBody>
              <DescriptionList>
                <DescriptionItem label={t.level}>
                  <ActivityLevelBadge level={event.level} />
                </DescriptionItem>
                <DescriptionItem
                  label={t.action}
                  action={
                    <FilterButton
                      label={t.onlyAction}
                      onFilter={() => onFilter('action', event.action)}
                    />
                  }
                >
                  <Code>{event.action}</Code>
                </DescriptionItem>
                <DescriptionItem
                  label={t.account}
                  action={
                    event.accountId && (
                      <FilterButton
                        label={t.onlyAccount}
                        onFilter={() => onFilter('accountId', event.accountId ?? '')}
                      />
                    )
                  }
                >
                  <ActivityAccount event={event} withEmail />
                </DescriptionItem>
                <DescriptionItem
                  label={t.app}
                  action={
                    <FilterButton
                      label={t.onlyApp}
                      onFilter={() => onFilter('appId', event.appId ?? 'core')}
                    />
                  }
                >
                  <ActivityAppMark event={event} />
                </DescriptionItem>
                <DescriptionItem label={t.eventId}>
                  <Code identifier>{event.id}</Code>
                </DescriptionItem>
                {event.accountId && (
                  <DescriptionItem label={t.accountId}>
                    <Code identifier>{event.accountId}</Code>
                  </DescriptionItem>
                )}
                {event.appId && (
                  <DescriptionItem label={t.appId}>
                    <Code identifier>{event.appId}</Code>
                  </DescriptionItem>
                )}
              </DescriptionList>
              <Stack asChild gap="sm">
                <section aria-labelledby="activity-event-details">
                  <SectionLabel asChild>
                    <h3 id="activity-event-details">{t.details}</h3>
                  </SectionLabel>
                  {Object.keys(event.details).length === 0 ? (
                    <Text muted>{t.noDetails}</Text>
                  ) : (
                    <CodeBlock>{JSON.stringify(event.details, null, 2)}</CodeBlock>
                  )}
                </section>
              </Stack>
            </SheetBody>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
