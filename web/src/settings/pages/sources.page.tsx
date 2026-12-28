import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Dialog, Empty, Row, Surface, usePageTitle } from '@ismou-workspace/ui';
import { HouseSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { useSettingsApps } from '../api/use-settings-apps';
import { SettingsIndexState } from '../features/renderer/settings-states';
import { SourceList } from '../features/sources/source-list';
import { connectableRows, connectedRows } from '../features/sources/source-rows';
import { useServerSpace } from '../features/sources/use-server-space';

/** Where what every app shows comes from: this server, and the accounts linked to it. */
export function SourcesPage() {
  const t = useMessages();
  usePageTitle(t.frame.sources);
  const shared = useSharedMessages().common;
  const navigate = useNavigate();
  const index = useSettingsApps();
  const space = useServerSpace();
  const administers = useHasPermission('admin:apps:write');
  const [connecting, setConnecting] = useState(false);
  if (!index.data) return <SettingsIndexState query={index} />;
  const connected = connectedRows(index.data.apps);
  const connectable = connectableRows(index.data.apps);
  return (
    <div className="mx-auto grid w-full max-w-170 grid-cols-1 gap-4">
      <h1 className="sr-only">{t.frame.sources}</h1>
      <p className="px-7 text-grey">{t.account.sourcesIntro}</p>
      <Surface padding="rows">
        <SourceList rows={connected}>
          <Row
            media={{ icon: HouseSimpleIcon }}
            title={t.account.onYourServer}
            {...(space && { detail: space })}
            chevron
            href={CORE_WEB_PATHS.settingsStorage}
            onOpen={() => void navigate(CORE_WEB_PATHS.settingsStorage)}
          />
        </SourceList>
      </Surface>
      {connectable.length > 0 && (
        <Button
          variant="white"
          icon={PlusIcon}
          className="justify-self-start"
          onClick={() => setConnecting(true)}
        >
          {t.account.connect}
        </Button>
      )}
      {!connectable.length && !connected.length && (
        <Empty
          title={t.account.noSource}
          action={
            administers && (
              <Button onClick={() => void navigate(CORE_WEB_PATHS.adminStore)}>
                {t.account.openStore}
              </Button>
            )
          }
        />
      )}
      <Dialog
        open={connecting}
        onClose={() => setConnecting(false)}
        title={t.account.connect}
        actions={<Button onClick={() => setConnecting(false)}>{shared.cancel}</Button>}
      >
        <p>{t.account.connectText}</p>
        <SourceList rows={connectable} />
      </Dialog>
    </div>
  );
}
