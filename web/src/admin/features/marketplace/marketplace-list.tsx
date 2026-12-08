import type {
  AppRepository,
  CoreCompatibility,
  Installation,
  InstallationState,
} from '@ismou-workspace/contracts';
import {
  AppLogo,
  Badge,
  BadgeList,
  Button,
  EmptyState,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  ErrorAlert,
  Identity,
  Inline,
  RowAction,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  RowListSkeleton,
  Stack,
  Text,
  TextLink,
} from '@ismou-workspace/ui';
import {
  ArrowClockwiseIcon,
  ArrowsClockwiseIcon,
  CopyIcon,
  DownloadSimpleIcon,
  PlugsConnectedIcon,
  StorefrontIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { appAddress } from '../../../shared/apps/app-address';
import { useMessages } from '../../../translations';
import { AppUpdatesBar } from './app-updates-bar';
import { UninstallDialog } from './uninstall-dialog';
import {
  isSettling,
  useInstallApp,
  useInstallations,
  useRemoveRepository,
  useRepositories,
  useRestartInstallation,
  useUpdateInstallation,
} from './use-marketplace';

const STATE_BADGES: Record<InstallationState, 'info' | 'subtle' | 'tag' | 'warning'> = {
  installing: 'info',
  starting: 'info',
  running: 'tag',
  stopped: 'subtle',
  failed: 'subtle',
  incompatible: 'warning',
};

/** Why a package doesn't run on this core, beside it: what would fix it. */
export function CompatibilityBadge({
  compatibility,
  core,
}: {
  compatibility: CoreCompatibility;
  core: string | null;
}) {
  const t = useMessages().admin.marketplace.compatibility;
  if (compatibility === 'compatible') return null;
  return (
    <Badge variant={compatibility === 'core-outdated' ? 'warning' : 'subtle'}>
      {compatibility === 'core-outdated' ? t.coreOutdated(core ?? '') : t.appOutdated}
    </Badge>
  );
}

interface MarketplaceRowProps {
  /** The repository offering the app; `undefined` once removed (the app keeps running). */
  repository: AppRepository | undefined;
  installation: Installation | undefined;
  canWrite: boolean;
  /** Ismou is being updated: nothing is installed, updated nor uninstalled meanwhile. */
  coreUpdating: boolean;
  onEnroll: (installation: Installation) => void;
  onUpdated: (appId: string) => void;
}

function MarketplaceRow({
  repository,
  installation,
  canWrite,
  coreUpdating,
  onEnroll,
  onUpdated,
}: MarketplaceRowProps) {
  const messages = useMessages();
  const t = messages.admin.marketplace;
  const install = useInstallApp();
  const update = useUpdateInstallation();
  const restart = useRestartInstallation();
  const remove = useRemoveRepository();
  const [uninstalling, setUninstalling] = useState(false);
  const listing = repository?.listing;
  const available = listing?.status === 'available' ? listing : undefined;
  const name = installation?.name ?? available?.package.name ?? repository?.url ?? '';
  const offered = installation?.update;
  const newerVersion = offered?.compatibility === 'compatible' ? offered.version : undefined;
  const busy = coreUpdating ? t.coreUpdating : undefined;
  const mayEnroll = installation?.state === 'running' && !installation.enrolled;
  /** Its repository, when the app can be installed from it now. */
  const installable =
    !installation && available?.compatibility === 'compatible' ? repository : undefined;

  const actions: EntityMenuAction[] = [
    ...(installation
      ? [
          {
            id: 'copy-address',
            label: messages.admin.apps.copyAddress,
            icon: <CopyIcon />,
            onSelect: () => void navigator.clipboard.writeText(installation.url),
          },
        ]
      : []),
    ...(installation && canWrite
      ? [
          {
            id: 'restart',
            label: t.restart,
            icon: <ArrowClockwiseIcon />,
            disabled: coreUpdating || isSettling(installation),
            onSelect: () => restart.mutate(installation.appId),
          },
        ]
      : []),
    ...(repository && !repository.builtIn && canWrite
      ? [
          {
            id: 'remove',
            label: t.removeRepository,
            icon: <TrashIcon />,
            destructive: !installation,
            onSelect: () => remove.mutate(repository.id),
          },
        ]
      : []),
    ...(installation && canWrite
      ? [
          {
            id: 'uninstall',
            label: t.uninstall.action,
            icon: <TrashIcon />,
            destructive: true,
            disabled: coreUpdating || isSettling(installation),
            onSelect: () => setUninstalling(true),
          },
        ]
      : []),
  ];
  const error = install.error ?? update.error ?? restart.error ?? remove.error;

  return (
    <EntityMenu label={t.actionsFor(name)} actions={actions}>
      <RowListItem>
        <RowColumns>
          <RowCell size="identity">
            <Identity
              media={<AppLogo src={available?.iconUrl} name={name} />}
              title={
                installation?.enrolled ? (
                  <TextLink href={installation.url} external>
                    <span className="truncate">{name}</span>
                  </TextLink>
                ) : (
                  name
                )
              }
              description={
                <span className="truncate">
                  {installation ? appAddress(installation.url) : repository?.url}
                </span>
              }
            />
          </RowCell>
          <RowCell>
            {available?.package.description && (
              <Text muted className="line-clamp-2">
                {available.package.description}
              </Text>
            )}
            {listing?.status === 'unavailable' && (
              <Text muted className="line-clamp-2">
                {listing.reason}
              </Text>
            )}
            {!repository && <Text muted>{t.repositoryRemoved}</Text>}
            {installation?.error && (
              <Text muted className="line-clamp-2">
                {installation.error}
              </Text>
            )}
            <BadgeList>
              {installation && (
                <Badge variant={STATE_BADGES[installation.state]}>
                  {installation.state === 'running' && !installation.enrolled
                    ? t.states.notEnrolled
                    : t.states[installation.state]}
                </Badge>
              )}
              {repository?.builtIn && <Badge variant="subtle">{t.builtIn}</Badge>}
              {!installation && available && (
                <CompatibilityBadge
                  compatibility={available.compatibility}
                  core={available.package.core}
                />
              )}
              {offered && (
                <CompatibilityBadge compatibility={offered.compatibility} core={offered.core} />
              )}
              {(installation?.version ?? available?.package.version) && (
                <Badge variant="subtle">
                  {t.version(installation?.version ?? available?.package.version ?? '')}
                </Badge>
              )}
            </BadgeList>
            <ErrorAlert title={t.failed} error={error} />
          </RowCell>
          {canWrite && (installation || installable) && (
            <RowCell size="content">
              <Inline gap="sm">
                {installable && (
                  <Button
                    size="sm"
                    loading={install.isPending}
                    disabled={coreUpdating}
                    title={busy}
                    onClick={() => install.mutate(installable.id)}
                  >
                    <DownloadSimpleIcon />
                    {install.isPending ? t.installing : t.install}
                  </Button>
                )}
                {mayEnroll && (
                  <Button size="sm" onClick={() => onEnroll(installation)}>
                    <PlugsConnectedIcon />
                    {t.enroll}
                  </Button>
                )}
                {installation && (newerVersion || isSettling(installation)) && (
                  <Button
                    size="sm"
                    loading={update.isPending || isSettling(installation)}
                    disabled={coreUpdating}
                    title={busy}
                    onClick={() =>
                      update.mutate(installation.appId, {
                        onSuccess: () => onUpdated(installation.appId),
                      })
                    }
                  >
                    <ArrowsClockwiseIcon />
                    {isSettling(installation)
                      ? t.states[installation.state]
                      : t.update(newerVersion ?? '')}
                  </Button>
                )}
                {installation && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={coreUpdating || isSettling(installation)}
                    title={busy}
                    onClick={() => setUninstalling(true)}
                  >
                    <TrashIcon />
                    {t.uninstall.action}
                  </Button>
                )}
              </Inline>
            </RowCell>
          )}
        </RowColumns>
        {actions.length > 0 && (
          <RowAction>
            <EntityMenuButton />
          </RowAction>
        )}
        {installation && (
          <UninstallDialog
            installation={installation}
            open={uninstalling}
            onOpenChange={setUninstalling}
          />
        )}
      </RowListItem>
    </EntityMenu>
  );
}

export interface MarketplaceListProps {
  canWrite: boolean;
  /** Ismou is being updated: apps wait until it is back. */
  coreUpdating: boolean;
  /** Enrolls an installed app again (an administrator revoked it). */
  onEnroll: (installation: Installation) => void;
  /** An app was updated: its new version is on its way. */
  onUpdated: (appId: string) => void;
}

/**
 * The apps of the trusted repositories, Ismou's own first, with what runs of them, and the
 * installed apps left. From one update waiting on, a bar updates them all.
 */
export function MarketplaceList({
  canWrite,
  coreUpdating,
  onEnroll,
  onUpdated,
}: MarketplaceListProps) {
  const t = useMessages().admin.marketplace;
  const repositories = useRepositories();
  const installations = useInstallations();

  if (repositories.isPending || installations.isPending) {
    return <RowListSkeleton label={t.loading} rows={3} media="square" badges={2} />;
  }
  if (repositories.isError || installations.isError) {
    return <ErrorAlert title={t.loadFailed} error={repositories.error ?? installations.error} />;
  }
  const byAppId = new Map(
    installations.data.installations.map((installation) => [installation.appId, installation]),
  );
  const rows: {
    key: string;
    repository: AppRepository | undefined;
    installation: Installation | undefined;
  }[] = repositories.data.repositories.map((repository) => {
    const appId =
      repository.listing.status === 'available' ? repository.listing.package.id : undefined;
    const installation = appId ? byAppId.get(appId) : undefined;
    if (appId) byAppId.delete(appId);
    return { key: repository.id, repository, installation };
  });
  for (const installation of byAppId.values()) {
    rows.push({ key: installation.appId, repository: undefined, installation });
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        variant="plain"
        icon={<StorefrontIcon />}
        title={t.empty.title}
        description={t.empty.description}
      />
    );
  }
  return (
    <Stack gap="md">
      <AppUpdatesBar
        installations={installations.data.installations}
        canWrite={canWrite}
        coreUpdating={coreUpdating}
        onUpdated={onUpdated}
      />
      <RowList aria-label={t.title}>
        {rows.map(({ key, repository, installation }) => (
          <MarketplaceRow
            key={key}
            repository={repository}
            installation={installation}
            canWrite={canWrite}
            coreUpdating={coreUpdating}
            onEnroll={onEnroll}
            onUpdated={onUpdated}
          />
        ))}
      </RowList>
    </Stack>
  );
}
