import { type ActivityEventQuery, ActivityEventQuerySchema } from '@ismou-workspace/core-contracts';
import { useSearchParams } from 'react-router';

/** The log's filters, as the address holds them; `from` and `to` are days (`2026-12-28`). */
export const FILTERS = ['account', 'app', 'via', 'action', 'level', 'from', 'to'] as const;
export type FilterName = (typeof FILTERS)[number];
export type Filters = Partial<Record<FilterName, string>>;

/** How far back the log goes. */
export const KEPT_DAYS = 90;

const pad = (value: number) => String(value).padStart(2, '0');

/** A day of the person's own calendar. */
export const dayOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const daysAgo = (days: number, now = new Date()) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);

export function parseDay(day: string | undefined): Date | undefined {
  if (!day || !/^\d{4}-\d\d-\d\d$/.test(day)) return undefined;
  const date = new Date(`${day}T00:00:00`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** What to ask the log: what the address says that means something. */
export function queryOf(filters: Filters): ActivityEventQuery {
  const from = parseDay(filters.from);
  const to = parseDay(filters.to);
  to?.setHours(23, 59, 59, 999);
  const asked = {
    accountId: filters.account,
    appId: filters.app,
    viaAppId: filters.via,
    action: filters.action,
    level: filters.level,
    from: from?.toISOString(),
    to: to?.toISOString(),
  };
  const { shape } = ActivityEventQuerySchema;
  return Object.fromEntries(
    Object.entries(asked).filter(
      ([name, value]) =>
        value !== undefined && shape[name as keyof typeof shape].safeParse(value).success,
    ),
  );
}

export function useFilters() {
  const [search, setSearch] = useSearchParams();
  const filters: Filters = {};
  for (const name of FILTERS) {
    const value = search.get(name);
    if (value) filters[name] = value;
  }
  const change = (next: Filters) =>
    setSearch(
      (params) => {
        const changed = new URLSearchParams(params);
        for (const name of FILTERS) {
          if (!(name in next)) continue;
          const value = next[name];
          if (value) changed.set(name, value);
          else changed.delete(name);
        }
        return changed;
      },
      { replace: true },
    );
  const clear = () => change(Object.fromEntries(FILTERS.map((name) => [name, undefined])));
  return { filters, change, clear, filtered: Object.keys(filters).length > 0 };
}
