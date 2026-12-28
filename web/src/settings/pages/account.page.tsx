import { useAppSession } from '@ismou-workspace/app-react';
import type { AccountPreferences } from '@ismou-workspace/contracts';
import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { Notice } from '@ismou-workspace/ui';
import { useParams } from 'react-router';
import { usePushPermission } from '../../shared/notifications/use-push-subscription';
import { useMessages } from '../../translations';
import { ProfileHead } from '../features/account/profile-head';
import { SettingsPageView } from '../features/renderer/settings-page';

/** Ismou's own settings for the account: the profile, and the pages under it. */
export function AccountPage() {
  const t = useMessages().account;
  const { page = 'main' } = useParams();
  const push = usePushPermission(useAppSession().preferences.notifications);
  const main = page === 'main';
  return (
    <SettingsPageView
      key={page}
      appId={CORE_SETTINGS_APP_ID}
      scope="account"
      page={page}
      {...(main && {
        head: (
          <>
            <ProfileHead />
            {push.blocked && <Notice tone="warning" title={t.notificationsBlocked} />}
          </>
        ),
        onPick: (field, value) => {
          if (field === 'notifications') push.picked(value as AccountPreferences['notifications']);
        },
      })}
    />
  );
}
