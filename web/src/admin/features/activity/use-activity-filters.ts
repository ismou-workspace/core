import {
  ActivityActionSchema,
  type ActivityLevel,
  ActivityLevelSchema,
} from '@ismou-workspace/contracts';
import type { ActivityEventQuery } from '@ismou-workspace/core-contracts';
import { useSearchParams } from 'react-router';

/** The filters of the Logs page, as the URL search params keep them. */
export interface ActivityFilters {
  accountId?: string;
  /** An app's id, or `core`. */
  appId?: string;
  /** Minimum level. */
  level?: ActivityLevel;
  action?: string;
  /** Calendar days (`YYYY-MM-DD`, local time), both included. */
  from?: string;
  to?: string;
}

export type ActivityFilterName = keyof ActivityFilters;

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function readDay(value: string | null): string | undefined {
  return value && DAY_PATTERN.test(value) ? value : undefined;
}

/** Unknown or malformed values (an edited URL) are ignored rather than sent. */
function readFilters(params: URLSearchParams): ActivityFilters {
  const level = ActivityLevelSchema.safeParse(params.get('level'));
  const action = ActivityActionSchema.safeParse(params.get('action'));
  return {
    accountId: params.get('accountId') || undefined,
    appId: params.get('appId') || undefined,
    level: level.success ? level.data : undefined,
    action: action.success ? action.data : undefined,
    from: readDay(params.get('from')),
    to: readDay(params.get('to')),
  };
}

/** A local calendar day as an instant: its first millisecond, or its last one. */
function dayBound(day: string, bound: 'start' | 'end'): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const instant =
    bound === 'start'
      ? new Date(year, month - 1, date, 0, 0, 0, 0)
      : new Date(year, month - 1, date, 23, 59, 59, 999);
  return instant.toISOString();
}

/** What the API is asked for these filters. */
export function toActivityEventQuery(filters: ActivityFilters): ActivityEventQuery {
  return {
    accountId: filters.accountId,
    appId: filters.appId,
    level: filters.level,
    action: filters.action,
    from: filters.from && dayBound(filters.from, 'start'),
    to: filters.to && dayBound(filters.to, 'end'),
  };
}

/** The filters, kept in the URL so a filtered view can be shared or reloaded. */
export function useActivityFilters() {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);

  function setFilter(name: ActivityFilterName, value: string | undefined) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  }

  function clearFilters() {
    setParams(new URLSearchParams(), { replace: true });
  }

  const isFiltered = Object.values(filters).some((value) => value !== undefined);
  return { filters, setFilter, clearFilters, isFiltered };
}
