import type { ActivityEvent } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Badge, GroupTitle, List, Row } from '@ismou-workspace/ui';
import { HouseIcon } from '@phosphor-icons/react';
import { useMessages } from '../../../translations';
import { dayOf } from './filters';
import { useEventWords } from './words';

/** The events under their day, newest first. */
export function EventList({
  events,
  onOpen,
}: {
  events: readonly ActivityEvent[];
  onOpen: (event: ActivityEvent) => void;
}) {
  const t = useMessages().activity;
  const words = useEventWords();
  const locale = useLocale();
  const days = new Map<string, ActivityEvent[]>();
  for (const event of events) {
    const day = dayOf(new Date(event.occurredAt));
    days.set(day, [...(days.get(day) ?? []), event]);
  }
  const dayName = new Intl.DateTimeFormat(locale, { dateStyle: 'full' });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' });
  return (
    <div className="grid grid-cols-1">
      {[...days].map(([day, happened]) => (
        <section key={day}>
          <GroupTitle>
            {day === dayOf(new Date()) ? t.today : dayName.format(new Date(`${day}T12:00:00`))}
          </GroupTitle>
          <List>
            {happened.map((event) => (
              <Row
                key={event.id}
                media={
                  event.account
                    ? { person: { name: event.account.name } }
                    : event.app
                      ? { app: event.app.iconUrl }
                      : { icon: HouseIcon }
                }
                title={words.action(event.action)}
                detail={`${words.who(event)} · ${words.where(event)}`}
                end={
                  <>
                    {event.level !== 'info' && (
                      <Badge tone={event.level === 'warn' ? 'warning' : 'danger'}>
                        {event.level === 'warn' ? t.warning : t.error}
                      </Badge>
                    )}
                    <time dateTime={event.occurredAt}>
                      {time.format(new Date(event.occurredAt))}
                    </time>
                  </>
                }
                onOpen={() => onOpen(event)}
              />
            ))}
          </List>
        </section>
      ))}
    </div>
  );
}
