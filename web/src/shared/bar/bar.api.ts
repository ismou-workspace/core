import {
  AccountPreferencesSchema,
  CORE_SETTINGS_PATHS,
  type Locale,
  SettingsAppListSchema,
} from '@ismou-workspace/contracts';
import {
  BAR_API_PATHS,
  BarCommandListSchema,
  CORE_WEB_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

export function fetchCommands(locale: Locale, signal?: AbortSignal) {
  const path = `${BAR_API_PATHS.commands}?${new URLSearchParams({ locale })}`;
  return fetchJson(path, BarCommandListSchema, { signal });
}

/** Every setting's entry, the same answer Settings reads. */
export function fetchSettingsEntries(locale: Locale, signal?: AbortSignal) {
  const path = `${CORE_SETTINGS_PATHS.index}?${new URLSearchParams({ locale })}`;
  return fetchJson(path, SettingsAppListSchema, { signal });
}

export function setCompactRows(compactRows: boolean) {
  return fetchJson(CORE_WEB_API_PATHS.currentAccountPreferences, AccountPreferencesSchema, {
    method: 'PATCH',
    body: { compactRows },
  });
}
