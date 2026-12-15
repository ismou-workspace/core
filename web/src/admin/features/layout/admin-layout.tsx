import { AdminAppIcon } from '@ismou-workspace/ui';
import { useLocation, useNavigationType } from 'react-router';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { CoreFrame } from '../../../shared/frame/core-frame';
import { useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { EnrollAppAction } from '../enrollment/enroll-app-action';
import { AdminSearchPalette } from '../search/admin-search-palette';
import { useAdminNavigation } from './use-admin-navigation';

/** The Admin interface: platform administration, red, for holders of admin permissions. */
export function AdminLayout() {
  const t = useMessages().admin;
  const navigation = useAdminNavigation();
  const canEnroll = useHasPermission('admin:apps:write');
  // A page entered by a link comes from the right, one reached by the history's back from the left.
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  return (
    <CoreFrame
      interface="admin"
      appIcon={<AdminAppIcon />}
      appName={t.name}
      primary="blue"
      home={CORE_WEB_PATHS.admin}
      navigation={navigation}
      action={canEnroll ? <EnrollAppAction /> : undefined}
      search={<AdminSearchPalette />}
      showVersion
      pageKey={pathname}
      pageDirection={navigationType === 'POP' ? 'back' : 'forward'}
    />
  );
}
