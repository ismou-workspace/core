import type { ActivityEvent } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Badge, SettingGroup, SettingRow } from '@ismou-workspace/ui';
import { HouseIcon } from '@phosphor-icons/react';
import { useMessages } from '../../../translations';
import { useEventWords } from './words';

const UNITS = [
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
] as const;

/** "12 minutes ago", in the language of the page. */
function agoOf(date: Date, locale: string, now = Date.now()) {
  const seconds = (date.getTime() - now) / 1000;
  const [unit, size] = UNITS.find(([, size]) => Math.abs(seconds) >= size) ?? UNITS[2];
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
    Math.round(seconds / size),
    unit,
  );
}

/**
 * The events, newest first, in one card: each says who did what, and where and when it was. An
 * event with no account is named by its app.
 */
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
  return (
    <SettingGroup label={t.recent}>
      {events.map((event) => {
        const actor = event.account
          ? words.who(event)
          : event.accountId
            ? t.deletedAccount
            : words.where(event);
        return (
          <SettingRow
            key={event.id}
            media={
              event.account
                ? { person: { name: event.account.name } }
                : event.app
                  ? { app: event.app.iconUrl }
                  : { icon: HouseIcon }
            }
            title={`${actor}. ${words.action(event.action)}`}
            detail={`${words.where(event)}, ${agoOf(new Date(event.occurredAt), locale)}`}
            end={
              event.level !== 'info' && (
                <Badge tone={event.level === 'warn' ? 'warning' : 'danger'}>
                  {event.level === 'warn' ? t.warning : t.error}
                </Badge>
              )
            }
            onOpen={() => onOpen(event)}
          />
        );
      })}
    </SettingGroup>
  );
}
