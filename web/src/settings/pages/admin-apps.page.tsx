import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { Button } from '@ismou-workspace/ui';
import { PlusIcon, StorefrontIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { UpdateAll } from '../features/apps/update-all';
import { EnrollDialog } from '../features/enrollment/enroll-dialog';
import { SettingsPageView } from '../features/renderer/settings-page';

/** An app's address, to add: the page an app not yet added links here with. */
const ENROLL_PARAM = 'enroll';

function AddApps() {
  const t = useMessages().admin.apps;
  const navigate = useNavigate();
  const writes = useHasPermission('admin:apps:write');
  const [search, setSearch] = useSearchParams();
  const [opened, setOpened] = useState(false);
  const url = search.get(ENROLL_PARAM) ?? undefined;
  const close = () => {
    setOpened(false);
    if (url) {
      setSearch(
        (params) => {
          const next = new URLSearchParams(params);
          next.delete(ENROLL_PARAM);
          return next;
        },
        { replace: true },
      );
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="white"
        icon={StorefrontIcon}
        onClick={() => void navigate(CORE_WEB_PATHS.adminStore)}
      >
        {t.store}
      </Button>
      {writes && (
        <Button variant="white" icon={PlusIcon} onClick={() => setOpened(true)}>
          {t.addHosted}
        </Button>
      )}
      {writes && (opened || url) && <EnrollDialog {...(url && { url })} onClose={close} />}
    </div>
  );
}

/** The apps in the switcher's order, and the clients people install on their devices. */
export function AdminAppsPage() {
  return (
    <SettingsPageView
      appId={CORE_SETTINGS_APP_ID}
      scope="administration"
      page="apps"
      head={<UpdateAll />}
    >
      <AddApps />
    </SettingsPageView>
  );
}
