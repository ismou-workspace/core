import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { AppAddressingSettings } from '../features/marketplace/app-addressing-settings';
import { RestrictedNotice } from '../features/restricted-notice';
import { SettingsFrame } from '../features/settings/settings-frame';

/** Settings › Applications: where the apps Ismou runs live. */
export function AppSettingsPage() {
  const t = useMessages().admin.settings;
  const canRead = useHasPermission('admin:apps:read');
  const canWrite = useHasPermission('admin:apps:write');

  return (
    <SettingsFrame>
      {canRead ? (
        <AppAddressingSettings canWrite={canWrite} />
      ) : (
        <RestrictedNotice description={t.appsRestricted} />
      )}
    </SettingsFrame>
  );
}
