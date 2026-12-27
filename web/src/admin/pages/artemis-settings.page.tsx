import { Stack } from '@ismou-workspace/ui';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { FeaturesSection } from '../features/artemis/features-section';
import { ProvidersSection } from '../features/artemis/providers-section';
import { RestrictedNotice } from '../features/restricted-notice';
import { SettingsFrame } from '../features/settings/settings-frame';

/** Settings › Artemis: the providers Artemis reaches and what each does, for everyone. */
export function ArtemisSettingsPage() {
  const t = useMessages().admin.settings;
  const canWrite = useHasPermission('admin:apps:write');

  return (
    <SettingsFrame>
      {canWrite ? (
        <Stack gap="none">
          <ProvidersSection />
          <FeaturesSection />
        </Stack>
      ) : (
        <RestrictedNotice description={t.artemisRestricted} />
      )}
    </SettingsFrame>
  );
}
