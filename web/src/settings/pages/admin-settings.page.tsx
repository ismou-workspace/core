import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { useLocation, useParams, useSearchParams } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { RestoreGate } from '../features/backup/restore-gate';
import { SettingsPageView } from '../features/renderer/settings-page';

/** Administration drawn by the renderer: people, backup, and an app's server settings. */
export function AdminSettingsPage() {
  const { appId, page } = useParams();
  const { pathname } = useLocation();
  const [search] = useSearchParams();
  const own = pathname === CORE_WEB_PATHS.adminPeople ? 'people' : 'backup';
  const name = appId ? page : own;
  const view = (
    <SettingsPageView
      key={pathname}
      appId={appId ?? CORE_SETTINGS_APP_ID}
      scope="administration"
      {...(name && { page: name })}
      of={search.get('of') ?? undefined}
    />
  );
  return pathname === CORE_WEB_PATHS.adminBackup ? <RestoreGate>{view}</RestoreGate> : view;
}
