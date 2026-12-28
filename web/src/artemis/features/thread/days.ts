import type { ArtemisMessages } from '../../translations';

/** The day of a moment, in the reader's time zone. */
export const dayOf = (moment: string | Date) => new Date(moment).toDateString();

export function dayLabel(day: string, t: ArtemisMessages, locale: string, now = new Date()) {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === dayOf(now)) return t.today;
  if (day === dayOf(yesterday)) return t.yesterday;
  const date = new Date(day);
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  }).format(date);
}
