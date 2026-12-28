import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { useQuery } from '@tanstack/react-query';
import { fetchSettingsPage } from '../../api/settings.api';
import { settingsPageKey } from '../renderer/use-settings-page';

const CORE = { appId: CORE_SETTINGS_APP_ID, scope: 'account' } as const;

/** "{used} of {total} used", as the storage page says it, once the apps have answered. */
export function useServerSpace() {
  const locale = useLocale();
  const { data } = useQuery({
    queryKey: settingsPageKey(CORE, 'storage', undefined, locale),
    queryFn: ({ signal }) => fetchSettingsPage(CORE, 'storage', undefined, signal),
  });
  return data?.blocks.find((block) => block.block === 'meter')?.text;
}
