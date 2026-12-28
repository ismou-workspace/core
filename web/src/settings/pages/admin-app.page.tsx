import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { useParams } from 'react-router';
import { UpdateReviewDialog } from '../features/apps/update-review-dialog';
import { SettingsPageView } from '../features/renderer/settings-page';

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
    >
      <UpdateReviewDialog appId={appId} />
    </SettingsPageView>
  );
}
