import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { Button } from '@ismou-workspace/ui';
import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import { fillBar } from '../../core-bar';
import { useMessages } from '../../translations';
import { SettingsPageView } from '../features/renderer/settings-page';

/** What the account keeps on this server, and a question for Artemis about it. */
export function StoragePage() {
  const t = useMessages().account;
  return (
    <SettingsPageView appId={CORE_SETTINGS_APP_ID} scope="account" page="storage">
      <Button
        variant="white"
        icon={MagnifyingGlassIcon}
        className="justify-self-start"
        onClick={() => fillBar(t.storageQuestion)}
      >
        {t.seeSpace}
      </Button>
    </SettingsPageView>
  );
}
