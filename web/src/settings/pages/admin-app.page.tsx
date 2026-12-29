import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { AppIcon } from '@ismou-workspace/ui';
import { useParams } from 'react-router';
import { useSettingsApps } from '../api/use-settings-apps';
import { UpdateReviewDialog } from '../features/apps/update-review-dialog';
import { SettingsPageView } from '../features/renderer/settings-page';

/** The app's icon, at the head of its page: 96 px, as the preview draws it. */
function AppHead({ appId }: { appId: string }) {
  const app = useSettingsApps().data?.apps.find(({ id }) => id === appId);
  return app && <AppIcon src={app.iconUrl} size={96} />;
}

/** One app: what it may do, where it lives, what manages it. */
export function AdminAppPage() {
  const { appId = '' } = useParams();
  return (
    <SettingsPageView
      key={appId}
      appId={CORE_SETTINGS_APP_ID}
      scope="administration"
      page="app"
      of={appId}
      head={<AppHead appId={appId} />}
    >
      <UpdateReviewDialog appId={appId} />
    </SettingsPageView>
  );
}
