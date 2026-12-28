import { Empty, FolderGrid, Notice, usePageTitle } from '@ismou-workspace/ui';
import { useSearchParams } from 'react-router';
import { useMessages } from '../../translations';
import { useSettingsApps } from '../api/use-settings-apps';
import { AppCard } from '../features/apps/app-card';
import { SettingsIndexState } from '../features/renderer/settings-states';

/** The apps with settings of the account's own, Artemis first. */
export function AppsPage() {
  const t = useMessages();
  usePageTitle(t.frame.apps);
  const index = useSettingsApps();
  const [search] = useSearchParams();
  const unopened = search.get('unopened');
  if (!index.data) return <SettingsIndexState query={index} />;
  const apps = index.data.apps
    .filter((app) => app.place === 'apps' && app.scopes.account && app.id !== 'core')
    .sort((one, other) => Number(other.id === 'artemis') - Number(one.id === 'artemis'));
  return (
    <div className="grid grid-cols-1 gap-7">
      <h1 className="sr-only">{t.frame.apps}</h1>
      {unopened && <Notice tone="warning" title={t.account.unopened(unopened)} />}
      {apps.length ? (
        <FolderGrid>
          {apps.map((app) => (
            <AppCard key={app.id} app={app} />
          ))}
        </FolderGrid>
      ) : (
        <Empty title={t.account.noApp}>{t.account.noAppText}</Empty>
      )}
    </div>
  );
}
