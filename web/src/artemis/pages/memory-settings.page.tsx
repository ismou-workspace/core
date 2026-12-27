import { useAppSession } from '@ismou-workspace/app-react';
import { SettingsSection, Stack } from '@ismou-workspace/ui';
import { DeveloperModeSection } from '../features/settings/developer-mode';
import { MemoryList } from '../features/settings/memory-list';
import { useMessages } from '../translations';

/** The settings' memory tab: what Artemis remembers about the account. */
export function MemorySettingsPage() {
  const t = useMessages().settings;
  const { administrator } = useAppSession();
  return (
    <Stack gap="none">
      <SettingsSection title={t.memory.title} description={t.memory.description}>
        <MemoryList />
      </SettingsSection>
      {administrator && <DeveloperModeSection />}
    </Stack>
  );
}
