import { useLocale } from '@ismou-workspace/translations/react';
import { useQuery } from '@tanstack/react-query';
import { fetchSettingsIndex } from './settings.api';

export const SETTINGS_INDEX_QUERY_KEY = ['settings', 'index'] as const;

/** Every app with settings this account may see, with what each says of itself. */
export function useSettingsApps() {
  const locale = useLocale();
  return useQuery({
    queryKey: [...SETTINGS_INDEX_QUERY_KEY, locale],
    queryFn: ({ signal }) => fetchSettingsIndex(signal),
  });
}
