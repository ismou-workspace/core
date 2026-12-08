import type { ActivityEvent } from '@ismou-workspace/core-contracts';
import {
  Button,
  Caption,
  Code,
  cn,
  EmptyState,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  ErrorAlert,
  RowAction,
  RowList,
  RowListItem,
  RowTarget,
  SectionLabel,
  Skeleton,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { useTranslator } from '@ismou-workspace/web-kit';
import { ArrowSquareOutIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../../translations';
import { ActivityEventSheet } from './activity-event-sheet';
import { ActivityFiltersBar } from './activity-filters';
import { ActivityAccount, ActivityAppMark, ActivityLevelBadge } from './activity-identity';
import { useActivityTime } from './activity-time';
import { useActivityEvents } from './use-activity-events';
import { toActivityEventQuery, useActivityFilters } from './use-activity-filters';

const SKELETON_ROWS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

/**
 * Dense rows of columns (time, level, action, account, app) that line up from one row to the
 * next and with the heading row; on small screens the action leads and the rest wraps under it.
 */
const COLUMNS = {
  row: 'flex flex-wrap gap-x-4 gap-y-1.5 sm:flex-nowrap',
  time: 'sm:w-26 sm:shrink-0',
  level: 'sm:w-22 sm:shrink-0',
  action: 'w-full min-w-0 sm:w-auto sm:flex-1',
  account: 'min-w-0 sm:w-48 sm:shrink-0',
  app: 'min-w-0 sm:w-40 sm:shrink-0',
} as const;

interface ActivityRowProps {
  event: ActivityEvent;
  onOpen: () => void;
}

function ActivityRow({ event, onOpen }: ActivityRowProps) {
  const translator = useTranslator();
  const messages = useMessages();
  const t = messages.admin.logs;
  const time = useActivityTime();
  const label = translator.activityActionLabel(event.action);
  const actions: EntityMenuAction[] = [
    { id: 'open', label: messages.common.open, icon: <ArrowSquareOutIcon />, onSelect: onOpen },
  ];

  return (
    <EntityMenu label={t.actionsFor(label)} actions={actions}>
      <RowListItem>
        <RowTarget
          onClick={onOpen}
          aria-label={t.row(label, time.exact(event.occurredAt))}
          className={COLUMNS.row}
        >
          <span className={cn('flex min-w-0 items-baseline gap-2', COLUMNS.action, 'sm:order-3')}>
            <Text strong asChild className="truncate">
              <span>{label}</span>
            </Text>
            {label !== event.action && (
              <Code className="hidden truncate text-muted-foreground lg:inline">
                {event.action}
              </Code>
            )}
          </span>
          <time
            dateTime={event.occurredAt}
            title={time.exact(event.occurredAt)}
            className={cn('text-muted-foreground tabular-nums', COLUMNS.time, 'sm:order-1')}
          >
            {time.relative(event.occurredAt)}
          </time>
          <span className={cn(COLUMNS.level, 'sm:order-2')}>
            <ActivityLevelBadge level={event.level} />
          </span>
          <ActivityAccount event={event} className={cn(COLUMNS.account, 'sm:order-4')} />
          <ActivityAppMark
            event={event}
            className={cn('text-muted-foreground', COLUMNS.app, 'sm:order-5')}
          />
        </RowTarget>
        <RowAction>
          <EntityMenuButton />
        </RowAction>
      </RowListItem>
    </EntityMenu>
  );
}

function ActivityLogSkeleton() {
  const t = useMessages().admin.logs;
  return (
    <RowList role="status" aria-label={t.loading}>
      {SKELETON_ROWS.map((key) => (
        <RowListItem key={key} aria-hidden className={cn('px-3 py-2.5', COLUMNS.row)}>
          <Skeleton className={cn('h-3.5', COLUMNS.time)} />
          <Skeleton className={cn('h-5 rounded-full', COLUMNS.level)} />
          <Skeleton className={cn('h-3.5', COLUMNS.action)} />
          <Skeleton className={cn('h-3.5', COLUMNS.account)} />
          <Skeleton className={cn('h-3.5', COLUMNS.app)} />
        </RowListItem>
      ))}
    </RowList>
  );
}

/** The activity log with its filters (in the URL), newest first, older events on demand. */
export function ActivityLog() {
  const translator = useTranslator();
  const t = useMessages().admin.logs;
  const { filters, setFilter, clearFilters, isFiltered } = useActivityFilters();
  const events = useActivityEvents(toActivityEventQuery(filters));
  const [openedId, setOpenedId] = useState<string>();

  const all = events.data?.pages.flatMap((page) => page.events) ?? [];
  const opened = all.find((event) => event.id === openedId);

  let body: React.ReactNode;
  if (events.isPending) {
    body = <ActivityLogSkeleton />;
  } else if (events.isError) {
    body = <ErrorAlert title={t.failed} error={events.error} />;
  } else if (all.length === 0) {
    body = isFiltered ? (
      <EmptyState
        variant="plain"
        title={t.noMatch.title}
        description={t.noMatch.description}
        action={
          <Button variant="outline" size="sm" onClick={clearFilters}>
            {t.clearFilters}
          </Button>
        }
      />
    ) : (
      <EmptyState variant="plain" title={t.empty.title} description={t.empty.description} />
    );
  } else {
    body = (
      <Stack asChild gap="sm">
        <section aria-label={t.label}>
          {/* The heading row: the rows' columns, named. Room is kept for the rows' menu button. */}
          <SectionLabel aria-hidden className={cn('hidden pr-12 sm:flex', COLUMNS.row)}>
            <span className={COLUMNS.time}>{t.columns.time}</span>
            <span className={COLUMNS.level}>{t.columns.level}</span>
            <span className={COLUMNS.action}>{t.columns.action}</span>
            <span className={COLUMNS.account}>{translator.entity('account')}</span>
            <span className={COLUMNS.app}>{t.columns.app}</span>
          </SectionLabel>
          <RowList>
            {all.map((event) => (
              <ActivityRow key={event.id} event={event} onOpen={() => setOpenedId(event.id)} />
            ))}
          </RowList>
          {events.hasNextPage ? (
            <Button
              variant="ghost"
              size="sm"
              className="self-center text-muted-foreground"
              loading={events.isFetchingNextPage}
              onClick={() => events.fetchNextPage()}
            >
              {t.loadOlder}
            </Button>
          ) : (
            <Caption className="text-center">{t.end(all.length)}</Caption>
          )}
        </section>
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      <ActivityFiltersBar
        filters={filters}
        onChange={setFilter}
        onClear={clearFilters}
        isFiltered={isFiltered}
      />
      {body}
      <ActivityEventSheet
        event={opened}
        onOpenChange={(open) => !open && setOpenedId(undefined)}
        onFilter={(name, value) => {
          setOpenedId(undefined);
          setFilter(name, value);
        }}
      />
    </Stack>
  );
}
