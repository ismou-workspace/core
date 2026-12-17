import type { EnrolledApp, Installation } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Badge,
  Button,
  EmptyState,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  ErrorAlert,
  Identity,
  RowAction,
  RowCell,
  RowColumns,
  RowListSkeleton,
  SectionLabel,
  SortableRowList,
  SortableRowListItem,
  Stack,
  TextLink,
  toast,
} from '@ismou-workspace/ui';
import { useTranslator } from '@ismou-workspace/web-kit';
import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  ArrowsClockwiseIcon,
  CopyIcon,
  InfoIcon,
  PlugsIcon,
} from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { appAddress } from '../../../shared/apps/app-address';
import { useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { CompatibilityBadge } from '../marketplace/marketplace-list';
import {
  isSettling,
  useRestartInstallation,
  useUpdateInstallation,
} from '../marketplace/use-marketplace';
import { matchesSearch } from '../search/matches-search';
import { NoSearchResults } from '../search/no-search-results';
import { useListSearch } from '../search/use-list-search';
import { AppCapabilityBadges, AssistantBadge } from './app-capabilities';
import { AppDetailsSheet } from './app-details-sheet';
import { AppUpdateDialog } from './app-update-dialog';
import { EnrolledAppIcon } from './enrolled-app-icon';
import { RevokeAppDialog } from './revoke-app-dialog';
import { useAppDetails } from './use-app-details';
import { useEnrolledApps, useReorderApps } from './use-enrolled-apps';

/** What the page's search looks into. */
function appSearchFields(app: EnrolledApp): string[] {
  return [app.name, app.description ?? '', appAddress(app.url)];
}

/** The update of an app Ismou runs: its button, or what it waits for. */
function InstalledAppUpdate({
  installation,
  canUpdate,
  coreUpdating,
  onUpdated,
}: {
  installation: Installation;
  canUpdate: boolean;
  coreUpdating: boolean;
  onUpdated: (appId: string) => void;
}) {
  const messages = useMessages();
  const t = messages.admin.marketplace;
  const update = useUpdateInstallation();
  const offered = installation.update;
  const settling = isSettling(installation);
  if (!offered && !settling && installation.state !== 'waiting') return null;
  return (
    <RowCell size="content">
      {installation.state === 'waiting' && (
        <Badge variant="subtle" title={installation.error ?? undefined}>
          {t.states.waiting}
        </Badge>
      )}
      {offered && offered.compatibility !== 'compatible' && (
        <CompatibilityBadge compatibility={offered.compatibility} />
      )}
      {canUpdate && (settling || offered?.compatibility === 'compatible') && (
        <Button
          size="sm"
          loading={update.isPending || settling}
          disabled={coreUpdating}
          title={coreUpdating ? t.coreUpdating : undefined}
          onClick={() =>
            update.mutate(installation.appId, {
              onSuccess: () => onUpdated(installation.appId),
              onError: (error) => toast.error(t.failed, { description: error.message }),
            })
          }
        >
          <ArrowsClockwiseIcon />
          {settling ? t.states[installation.state] : t.update(offered?.version ?? '')}
        </Button>
      )}
    </RowCell>
  );
}

interface AppRowProps {
  app: EnrolledApp;
  /** Its installation, when Ismou runs it. */
  installation: Installation | undefined;
  coreUpdating: boolean;
  onUpdated: (appId: string) => void;
  canRevoke: boolean;
  /** Formats the day the app was enrolled, in the language spoken. */
  enrolledOn: Intl.DateTimeFormat;
  /** It is the assistant every app shows. */
  assistantInUse: boolean;
  /** Its details are open (the address names it). */
  viewingDetails: boolean;
  onViewingDetailsChange: (open: boolean) => void;
}

function AppRow({
  app,
  installation,
  coreUpdating,
  onUpdated,
  canRevoke,
  enrolledOn,
  assistantInUse,
  viewingDetails,
  onViewingDetailsChange,
}: AppRowProps) {
  const messages = useMessages();
  const t = messages.admin.apps;
  const [revoking, setRevoking] = useState(false);
  const [reviewingUpdate, setReviewingUpdate] = useState(false);
  const restart = useRestartInstallation();
  const host = appAddress(app.url);
  const { pendingUpdate } = app;
  const actions: EntityMenuAction[] = [
    ...(canRevoke && pendingUpdate
      ? [
          {
            id: 'review-update',
            label: t.update.review,
            icon: <ArrowsClockwiseIcon />,
            onSelect: () => setReviewingUpdate(true),
          },
        ]
      : []),
    {
      id: 'details',
      label: t.details.open,
      icon: <InfoIcon />,
      onSelect: () => onViewingDetailsChange(true),
    },
    {
      id: 'open',
      label: t.open,
      icon: <ArrowSquareOutIcon />,
      onSelect: () => window.open(app.url, '_blank', 'noopener,noreferrer'),
    },
    {
      id: 'copy-address',
      label: t.copyAddress,
      icon: <CopyIcon />,
      onSelect: () => void navigator.clipboard.writeText(app.url),
    },
    // Ismou runs it: its server starts again, on the version it runs.
    ...(canRevoke && installation
      ? [
          {
            id: 'restart',
            label: messages.admin.marketplace.restart,
            icon: <ArrowClockwiseIcon />,
            disabled: coreUpdating || isSettling(installation),
            onSelect: () =>
              restart.mutate(installation.appId, {
                onError: (error) =>
                  toast.error(messages.admin.marketplace.failed, { description: error.message }),
              }),
          },
        ]
      : []),
    ...(canRevoke
      ? [
          {
            id: 'revoke',
            label: t.revoke,
            icon: <PlugsIcon />,
            destructive: true,
            onSelect: () => setRevoking(true),
          },
        ]
      : []),
  ];

  return (
    <EntityMenu label={t.actionsFor(app.name)} actions={actions}>
      <SortableRowListItem id={app.id}>
        <RowColumns>
          <RowCell size="identity">
            <Identity
              media={<EnrolledAppIcon appUrl={app.url} name={app.name} />}
              title={
                <TextLink href={app.url} external>
                  <span className="truncate">{app.name}</span>
                </TextLink>
              }
              badge={
                installation && (
                  <Badge variant="subtle">
                    {messages.admin.marketplace.version(installation.version)}
                  </Badge>
                )
              }
              description={
                <span title={app.url}>
                  {t.enrolled(host, enrolledOn.format(new Date(app.enrolledAt)))}
                </span>
              }
            />
          </RowCell>
          <RowCell>
            <AppCapabilityBadges app={app}>
              {app.assistant && <AssistantBadge key="assistant" inUse={assistantInUse} />}
              {!app.listed && (
                <Badge key="unlisted" variant="subtle">
                  {messages.admin.capabilities.unlisted}
                </Badge>
              )}
              {pendingUpdate && (
                <Badge key="pending-update" variant="warning">
                  {t.update.pending}
                </Badge>
              )}
            </AppCapabilityBadges>
          </RowCell>
          {installation && (
            <InstalledAppUpdate
              installation={installation}
              canUpdate={canRevoke}
              coreUpdating={coreUpdating}
              onUpdated={onUpdated}
            />
          )}
        </RowColumns>
        <RowAction>
          <Button asChild variant="ghost" size="sm">
            <a
              href={app.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t.openNamed(app.name)}
            >
              <ArrowSquareOutIcon />
              {messages.common.open}
            </a>
          </Button>
          <EntityMenuButton />
        </RowAction>
        <AppDetailsSheet
          app={app}
          assistantInUse={assistantInUse}
          open={viewingDetails}
          onOpenChange={onViewingDetailsChange}
        />
        {canRevoke && <RevokeAppDialog app={app} open={revoking} onOpenChange={setRevoking} />}
        {canRevoke && pendingUpdate && (
          <AppUpdateDialog
            app={{ ...app, pendingUpdate }}
            open={reviewingUpdate}
            onOpenChange={setReviewingUpdate}
          />
        )}
      </SortableRowListItem>
    </EntityMenu>
  );
}

export interface AppListProps {
  /** The apps Ismou runs: their rows offer their updates. */
  installations: readonly Installation[];
  /** Ismou is being updated: apps wait until it is back. */
  coreUpdating: boolean;
  /** An app was asked to update: its new version is on its way. */
  onUpdated: (appId: string) => void;
}

/**
 * Every enrolled app with what it may do, filtered by the page's search; an app Ismou runs offers
 * its update. Administrators put them in order by their handles: the app switcher lists them the
 * same way.
 */
export function AppList({ installations, coreUpdating, onUpdated }: AppListProps) {
  const translator = useTranslator();
  const t = useMessages().admin.apps;
  const locale = useLocale();
  const enrolledOn = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }),
    [locale],
  );
  const apps = useEnrolledApps();
  const { query } = useListSearch();
  const canManage = useHasPermission('admin:apps:write');
  const reorder = useReorderApps();
  const details = useAppDetails();

  if (apps.isPending) {
    return <RowListSkeleton label={t.loading} rows={3} media="square" badges={2} />;
  }

  if (apps.isError) return <ErrorAlert title={t.failed} error={apps.error} />;

  const all = apps.data.apps;
  if (all.length === 0) {
    return (
      <EmptyState
        variant="plain"
        title={t.empty.title}
        description={canManage ? t.empty.canManage : t.empty.cannotManage}
      />
    );
  }

  const shown = all.filter((app) => matchesSearch(query, appSearchFields(app)));
  if (shown.length === 0) return <NoSearchResults title={t.noMatch} />;

  const filtered = shown.length !== all.length;
  const labels = Object.fromEntries(all.map((app) => [app.id, app.name]));
  const assistantId = all.find((app) => app.assistant)?.id;

  return (
    <Stack asChild gap="sm">
      <section aria-label={translator.entity('app', 2)}>
        <SectionLabel>{t.count(shown.length, all.length)}</SectionLabel>
        <SortableRowList
          ids={shown.map((app) => app.id)}
          labels={labels}
          // A filtered list hides where the others are: the order is set on the whole list.
          disabled={!canManage || filtered}
          onReorder={(appIds) =>
            reorder.mutate(appIds, {
              onError: (error) => toast.error(t.reorderFailed, { description: error.message }),
            })
          }
        >
          {shown.map((app) => (
            <AppRow
              key={app.id}
              app={app}
              installation={installations.find(({ appId }) => appId === app.id)}
              coreUpdating={coreUpdating}
              onUpdated={onUpdated}
              canRevoke={canManage}
              enrolledOn={enrolledOn}
              assistantInUse={app.id === assistantId}
              viewingDetails={details.appId === app.id}
              onViewingDetailsChange={(open) => details.show(open ? app.id : undefined)}
            />
          ))}
        </SortableRowList>
      </section>
    </Stack>
  );
}
