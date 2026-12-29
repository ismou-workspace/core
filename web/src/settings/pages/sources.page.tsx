import { useSharedMessages } from '@ismou-workspace/translations/react';
import {
  Badge,
  Button,
  Dialog,
  SettingColumns,
  SettingGroup,
  SettingRow,
  usePageTitle,
} from '@ismou-workspace/ui';
import { HouseSimpleIcon, PlusIcon, StorefrontIcon } from '@phosphor-icons/react';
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
    <div className="grid w-full min-w-0 gap-7">
      <h1 className="sr-only">{t.frame.sources}</h1>
      <SettingColumns>
        <SettingGroup label={t.account.sourcesIntro}>
          <SettingRow
            media={{ icon: HouseSimpleIcon }}
            title={t.account.onYourServer}
            {...(space && { detail: space })}
            href={CORE_WEB_PATHS.settingsStorage}
            onOpen={() => void navigate(CORE_WEB_PATHS.settingsStorage)}
          />
          {connected.map(({ key, title, iconUrl, path, detail, status, unheard }) => {
            const said =
              unheard === 'silent'
                ? t.account.notResponding
                : unheard === 'unopened'
                  ? t.account.notConnected
                  : detail;
            return (
              <SettingRow
                key={key}
                media={{ app: iconUrl }}
                title={title}
                {...(said && { detail: said })}
                {...(status && { end: <Badge tone={status.tone}>{status.label}</Badge> })}
                href={path}
                onOpen={() => void navigate(path)}
              />
            );
          })}
        </SettingGroup>
        <SettingGroup label={t.account.addSources}>
          {connectable.length > 0 && (
            <SettingRow
              media={{ icon: PlusIcon }}
              title={t.account.connect}
              onAct={() => setConnecting(true)}
            />
          )}
          {!connectable.length && !connected.length && (
            <SettingRow media={{ icon: PlusIcon }} title={t.account.noSource} />
          )}
          {administers && (
            <SettingRow
              media={{ icon: StorefrontIcon }}
              title={t.account.openStore}
              onOpen={() => void navigate(CORE_WEB_PATHS.adminStore)}
            />
          )}
        </SettingGroup>
      </SettingColumns>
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
