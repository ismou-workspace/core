import type { ActivityEvent } from '@ismou-workspace/core-contracts';
import { Button, Empty, PageState } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { EventDialog } from '../features/activity/event-dialog';
import { EventList } from '../features/activity/event-list';
import { FilterBar } from '../features/activity/filter-bar';
import { queryOf, useFilters } from '../features/activity/filters';
import { useActivity } from '../features/activity/use-activity';
import { PageColumn } from '../features/layout/page-column';
import { SettingsState } from '../features/renderer/settings-states';

function Log() {
  const t = useMessages().activity;
  const { filters, change, clear, filtered } = useFilters();
  const { pages, events, known } = useActivity(queryOf(filters));
  const [opened, setOpened] = useState<ActivityEvent>();

  let body: React.ReactNode;
  if (pages.isPending) body = <PageState state="loading" />;
  else if (pages.isError && !events.length) {
    body = <SettingsState state={{ kind: 'broken', onRetry: () => void pages.refetch() }} />;
  } else if (!events.length) {
    body = <Empty title={filtered ? t.noMatch : t.empty} />;
  } else {
    body = (
      <>
        <EventList events={events} onOpen={setOpened} />
        {pages.hasNextPage ? (
          <div className="flex justify-center">
            <Button busy={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>
              {t.older}
            </Button>
          </div>
        ) : (
          <p className="text-center text-grey text-small">{t.start}</p>
        )}
      </>
    );
  }

  return (
    <>
      <FilterBar filters={filters} events={known} onChange={change} onClear={clear} />
      {body}
      {opened && (
        <EventDialog event={opened} onClose={() => setOpened(undefined)} onFilter={change} />
      )}
    </>
  );
}

export function ActivityPage() {
  const t = useMessages().activity;
  if (!useHasPermission('admin:logs:read')) {
    return <Empty title={t.noRight}>{t.noRightText}</Empty>;
  }
  return (
    <PageColumn title={t.title} trail="admin">
      <Log />
    </PageColumn>
  );
}
