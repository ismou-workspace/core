import type { SettingsCall } from '@ismou-workspace/app-server';
import { hasPermissions, type Locale, type Permission } from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { HTTPException } from 'hono/http-exception';

/** Who the pages are drawn for: the account asking, from which browser. */
export interface Asking {
  current: AccountWithPermissions;
  sessionToken: string;
}

export const forbidden = () => new HTTPException(403, { message: 'These settings are not yours.' });

/** What the account asking may do on a page that takes a right to read, and one to change. */
export function rightsOf({ current }: Asking, read: Permission, write: Permission) {
  const writes = hasPermissions(current.permissions, [write]);
  return {
    reads: hasPermissions(current.permissions, [read]),
    writes,
    /** A 403 unless the page may be read. */
    requireRead() {
      if (!hasPermissions(current.permissions, [read])) throw forbidden();
    },
    /** A 403 unless its changes may be made: every action and field asks again. */
    requireWrite() {
      if (!writes) throw forbidden();
    },
  };
}

const UNITS = [
  ['year', 365 * 24 * 60 * 60],
  ['month', 30 * 24 * 60 * 60],
  ['week', 7 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
] as const;

/** "3 months ago", in the language of the call. */
export function ago(date: Date, { locale }: Pick<SettingsCall, 'locale'>, now = new Date()) {
  const seconds = (date.getTime() - now.getTime()) / 1000;
  const [unit, size] = UNITS.find(([, size]) => Math.abs(seconds) >= size) ?? ['minute', 60];
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
    Math.round(seconds / size),
    unit,
  );
}

/** "12 March": a day and its month in words, as the pages write a day. */
export const onDay = (date: Date, locale: Locale) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(date);

const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const;

/** "1.2 GB", "1,2 Go". */
export function fileSize(bytes: number, locale: Locale): string {
  const step = Math.min(
    bytes < 1000 ? 0 : Math.floor(Math.log10(bytes) / 3),
    BYTE_UNITS.length - 1,
  );
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: BYTE_UNITS[step],
    unitDisplay: step ? 'short' : 'long',
    maximumFractionDigits: 1,
  }).format(bytes / 1000 ** step);
}
