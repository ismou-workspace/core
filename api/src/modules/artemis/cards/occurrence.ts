import type { EntityCard } from '@ismou-workspace/contracts';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** How far a time zone's clock is from UTC at an instant. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(instant)
      .map(({ type, value }) => [type, Number(value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
  const { year, month, day, hour, minute, second } = parts;
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  return wall - Math.floor(instant / 1000) * 1000;
}

/** The time of a clock of the zone, as an instant, and the reverse. */
const wallOf = (instant: number, timeZone: string) => instant + offsetAt(instant, timeZone);
const instantOf = (wall: number, timeZone: string) =>
  wall - offsetAt(wall - offsetAt(wall, timeZone), timeZone);

function endOf(card: { start: string; end: string; timeZone?: string }, start: string): string {
  if (DATE_ONLY.test(card.start)) {
    const days = Date.parse(card.end) - Date.parse(card.start);
    return new Date(Date.parse(start.slice(0, 10)) + days).toISOString().slice(0, 10);
  }
  let timeZone = card.timeZone ?? 'UTC';
  try {
    offsetAt(0, timeZone);
  } catch {
    timeZone = 'UTC';
  }
  // The length is the one the zone's clock shows: a meeting of an hour stays one across a change.
  const length = wallOf(Date.parse(card.end), timeZone) - wallOf(Date.parse(card.start), timeZone);
  const end = instantOf(wallOf(Date.parse(start), timeZone) + length, timeZone);
  return Number.isFinite(end) ? new Date(end).toISOString() : card.end;
}

/**
 * An event's card for one occurrence of it, starting at `start`, as long as the series' own.
 * Any other card is left as it is.
 */
export function occurrenceOf(card: EntityCard, start: string): EntityCard {
  if (card.shape !== 'event' || !card.start || !card.end || Number.isNaN(Date.parse(start))) {
    return card;
  }
  const own = DATE_ONLY.test(card.start) ? start.slice(0, 10) : start;
  return { ...card, start: own, end: endOf(card, start) };
}

/** Where an occurrence opens: the thing's address, told its start. */
export function occurrenceUrl(url: string, start: string): string {
  try {
    const address = new URL(url);
    address.searchParams.set('start', start);
    return address.href;
  } catch {
    return url;
  }
}
