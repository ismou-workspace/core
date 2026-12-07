import { AdminAppIcon } from '@ismou-workspace/ui';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { CoreFrame } from '../../../shared/frame/core-frame';
import { useMessages } from '../../../translations';
import { AdminSearchPalette } from '../search/admin-search-palette';
import { useAdminNavigation } from './use-admin-navigation';

/** The Admin interface: platform administration, red, for holders of admin permissions. */
export function AdminLayout() {
  const t = useMessages().admin;
  const navigation = useAdminNavigation();

  return (
    <CoreFrame
      interface="admin"
      appIcon={<AdminAppIcon />}
      appName={t.name}
      primary="blue"
      home={CORE_WEB_PATHS.admin}
      navigation={navigation}
      search={<AdminSearchPalette />}
      showVersion
    />
  );
}
