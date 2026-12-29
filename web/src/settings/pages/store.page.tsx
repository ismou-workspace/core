import { useUndoable } from '@ismou-workspace/app-react';
import type { AppRepository, Installation } from '@ismou-workspace/core-contracts';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import {
  Badge,
  Button,
  Dialog,
  IconButton,
  Menu,
  Notice,
  PageState,
  SettingColumns,
  SettingGroup,
  SettingRow,
  usePageTitle,
} from '@ismou-workspace/ui';
import {
  ArrowSquareOutIcon,
  DotsThreeIcon,
  PlusIcon,
  SquaresFourIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { addRepository, installApp, removeRepository } from '../api/admin.api';
import { useAppsChanged, useInstallations, useRepositories } from '../api/use-admin';
import { useSettingsHead } from '../features/layout/settings-head';
import { SettingsState } from '../features/renderer/settings-states';
import { useOnline } from '../features/renderer/use-online';
import { AddRepositoryDialog } from '../features/store/add-repository-dialog';

type Available = Extract<AppRepository['listing'], { status: 'available' }>;

const isMoving = ({ state }: Installation) => state === 'installing' || state === 'starting';

/** The apps the trusted repositories offer: installed from here, or already there. */
function Store() {
  const t = useMessages().admin.store;
  const renderer = useMessages().renderer;
  const shared = useSharedMessages().common;
  const writes = useHasPermission('admin:apps:write');
  const online = useOnline();
  const repositories = useRepositories();
  const installations = useInstallations();
  const changed = useAppsChanged();
  const { done } = useUndoable();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<{ repository: AppRepository; name: string }>();

  if (repositories.isError || installations.isError) {
    return (
      <SettingsState
        state={{
          kind: 'broken',
          onRetry: () => {
            void repositories.refetch();
            void installations.refetch();
          },
        }}
      />
    );
  }
  if (!repositories.data || !installations.data) return <PageState state="loading" />;

  const installed = installations.data.installations;
  const offered = repositories.data.repositories.filter(({ listing }) => {
    if (listing.status !== 'available') return true;
    const installation = installed.find(({ appId }) => appId === listing.package.id);
    return !installation || isMoving(installation);
  });
  const here = installed.filter((each) => !isMoving(each));
  const enabled = writes && online;

  const act = async (call: () => Promise<unknown>) => {
    try {
      await call();
    } catch (error) {
      done({ message: error instanceof Error ? error.message : t.failed });
    }
    await changed();
  };

  const remove = ({ id, url }: AppRepository) =>
    act(async () => {
      await removeRepository(id);
      done({
        message: t.removed,
        undo: async () => {
          await addRepository({ url });
          await changed();
        },
      });
    });

  const more = (repository: AppRepository, name: string) => (
    <Menu
      align="end"
      trigger={<IconButton icon={DotsThreeIcon} label={t.more(name)} />}
      items={[
        {
          id: 'open',
          label: t.open,
          icon: ArrowSquareOutIcon,
          onSelect: () => void window.open(repository.url, '_blank', 'noopener'),
        },
        ...(enabled && !repository.builtIn
          ? [
              {
                id: 'remove',
                label: t.remove,
                icon: TrashIcon,
                danger: true,
                onSelect: () => setRemoving({ repository, name }),
              },
            ]
          : []),
      ]}
    />
  );

  const offerRow = (repository: AppRepository) => {
    const { listing } = repository;
    if (listing.status === 'unavailable') {
      return (
        <SettingRow
          key={repository.id}
          media={{ icon: SquaresFourIcon }}
          title={repository.url}
          detail={t.unreadable(listing.reason)}
          end={more(repository, repository.url)}
        />
      );
    }
    const { package: offer, iconUrl, compatibility }: Available = listing;
    const moving = installed.some(({ appId }) => appId === offer.id);
    const refused =
      compatibility === 'core-outdated'
        ? t.needsNewerCore
        : compatibility === 'app-outdated'
          ? t.needsNewerApp
          : undefined;
    return (
      <SettingRow
        key={repository.id}
        media={iconUrl ? { app: iconUrl } : { icon: SquaresFourIcon }}
        title={offer.name}
        detail={[refused ?? offer.description, t.version(offer.version)]
          .filter(Boolean)
          .join(' · ')}
        end={
          <>
            {moving ? (
              <Badge tone="info">{t.installing}</Badge>
            ) : refused ? (
              <Badge tone="warning">{t.incompatible}</Badge>
            ) : undefined}
            {!moving && !refused && writes && (
              <Button
                size="small"
                disabled={!online}
                onClick={() => void act(() => installApp(repository.id))}
              >
                {t.install}
              </Button>
            )}
            {more(repository, offer.name)}
          </>
        }
      />
    );
  };

  const installedRow = (installation: Installation) => {
    const repository = repositories.data.repositories.find(
      ({ id }) => id === installation.repositoryId,
    );
    const listing = repository?.listing;
    const iconUrl = listing?.status === 'available' ? listing.iconUrl : null;
    return (
      <SettingRow
        key={installation.appId}
        media={iconUrl ? { app: iconUrl } : { icon: SquaresFourIcon }}
        title={installation.name}
        detail={[installation.error, t.version(installation.version)].filter(Boolean).join(' · ')}
        end={
          <>
            <Badge tone="success">{t.installedBadge}</Badge>
            {repository && more(repository, installation.name)}
          </>
        }
      />
    );
  };

  return (
    <>
      {!online && <Notice tone="warning" title={renderer.offline} />}
      <SettingColumns>
        <SettingGroup label={t.available}>
          {offered.length ? (
            offered.map(offerRow)
          ) : (
            <SettingRow title={here.length ? t.everything : t.nothing} />
          )}
          {writes && (
            <SettingRow
              media={{ icon: PlusIcon }}
              title={t.add}
              disabled={!online}
              onAct={() => setAdding(true)}
            />
          )}
        </SettingGroup>
        <SettingGroup label={t.installed}>
          {here.length ? here.map(installedRow) : <SettingRow title={t.nothing} />}
        </SettingGroup>
      </SettingColumns>
      {adding && (
        <AddRepositoryDialog onClose={() => setAdding(false)} onAdded={() => void changed()} />
      )}
      {removing && (
        <Dialog
          open
          onClose={() => setRemoving(undefined)}
          title={t.removeTitle}
          actions={
            <>
              <Button onClick={() => setRemoving(undefined)}>{shared.cancel}</Button>
              <Button
                variant="ink"
                onClick={() => {
                  setRemoving(undefined);
                  void remove(removing.repository);
                }}
              >
                {t.removeConfirm}
              </Button>
            </>
          }
        >
          <p>{t.removeText(removing.name)}</p>
        </Dialog>
      )}
    </>
  );
}

export function StorePage() {
  const t = useMessages().admin.store;
  usePageTitle(t.title);
  useSettingsHead({ title: t.title, trail: 'admin' });
  if (!useHasPermission('admin:apps:read')) {
    return <SettingsState state={{ kind: 'noRight', right: 'admin:apps:read' }} />;
  }
  return (
    <>
      <h1 className="sr-only">{t.title}</h1>
      <Store />
    </>
  );
}
