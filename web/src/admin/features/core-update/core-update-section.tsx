import type { CoreStatus } from '@ismou-workspace/core-contracts';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  CodeBlock,
  CoreAppIcon,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  Identity,
  Inline,
  InlineNote,
  Progress,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  RowListSkeleton,
  SectionLabel,
  Stack,
  Text,
  TextLink,
} from '@ismou-workspace/ui';
import {
  ArrowClockwiseIcon,
  ArrowsClockwiseIcon,
  InfoIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../../translations';
import type { CoreUpdatePhase, useCoreUpdate } from './use-core-update';

/** How far an update is, each phase a step of the bar: it never seems stuck, nor goes back. */
const PHASE_PROGRESS: Record<Exclude<CoreUpdatePhase, 'idle'>, number> = {
  downloading: 20,
  installing: 50,
  restarting: 75,
  reloading: 100,
};

interface ConfirmUpdateDialogProps {
  release: Extract<CoreStatus['release'], { status: 'available' }>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  pending: boolean;
}

/**
 * What updating does (Ismou restarts), and to the apps: those that don't run on the release as
 * they are update with it, or pause until their release comes; every other one keeps running.
 */
function ConfirmUpdateDialog({
  release,
  open,
  onOpenChange,
  onConfirm,
  pending,
}: ConfirmUpdateDialogProps) {
  const messages = useMessages();
  const t = messages.admin.core.confirm;
  const updating = release.apps.filter(({ updatesTo }) => updatesTo !== null);
  const pausing = release.apps.some(({ updatesTo }) => updatesTo === null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.title(release.version)}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        {release.apps.length === 0 ? (
          <Text muted>{t.appsKeepRunning}</Text>
        ) : (
          <Alert variant={pausing ? 'warning' : 'info'}>
            {pausing ? <WarningCircleIcon /> : <ArrowsClockwiseIcon />}
            <AlertTitle>{t.appsTitle}</AlertTitle>
            <AlertDescription>
              <ul>
                {release.apps.map(({ appId, name, updatesTo }) => (
                  <li key={appId}>
                    {updatesTo === null ? t.appPauses(name) : t.appUpdates(name, updatesTo)}
                  </li>
                ))}
              </ul>
              {t.othersKeepRunning}
            </AlertDescription>
          </Alert>
        )}
        {release.notes && (
          <TextLink href={release.notes} external>
            {t.notes}
          </TextLink>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{messages.common.cancel}</Button>
          </DialogClose>
          <Button loading={pending} onClick={onConfirm}>
            <ArrowsClockwiseIcon />
            {updating.length > 0 ? t.actionWithApps(updating.length) : t.action(release.version)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface CoreUpdateSectionProps {
  canWrite: boolean;
  /** Apps are being installed or updated: the core waits until they are done. */
  appsBusy: boolean;
  core: ReturnType<typeof useCoreUpdate>;
}

/**
 * Ismou itself, above its apps: its version, its latest release and the update to it. Updating
 * shows each step on a bar (downloading, installing, restarting), keeps asking while Ismou
 * restarts, and reloads the page on the new version; a version that didn't start is said here,
 * the previous one running again.
 */
export function CoreUpdateSection({ canWrite, appsBusy, core }: CoreUpdateSectionProps) {
  const t = useMessages().admin.core;
  const [confirming, setConfirming] = useState(false);
  const { status, check, update, phase, updating } = core;

  if (status.isPending) {
    return <RowListSkeleton label={t.loading} rows={1} media="square" badges={1} />;
  }
  if (!status.data) return <ErrorAlert title={t.loadFailed} error={status.error} />;

  const { version, release, updatable, lastUpdate } = status.data;
  const available = release.status === 'available' ? release : undefined;
  const target = status.data.update.version ?? available?.version ?? '';
  const failedUpdate =
    lastUpdate?.outcome === 'rolled-back' && lastUpdate.from === version ? lastUpdate : undefined;

  const description = updating
    ? phase === 'idle'
      ? t.steps.downloading(target)
      : phase === 'reloading'
        ? t.steps.reloading
        : phase === 'restarting'
          ? t.steps.restarting
          : t.steps[phase](target)
    : available
      ? t.available(available.version)
      : release.status === 'up-to-date'
        ? t.upToDate
        : t.unavailable;

  return (
    <Stack asChild gap="sm">
      <section aria-labelledby="core-version">
        <SectionLabel asChild>
          <h2 id="core-version">{t.title}</h2>
        </SectionLabel>
        <RowList aria-label={t.title}>
          <RowListItem>
            <RowColumns>
              <RowCell size="identity">
                <Identity
                  media={<CoreAppIcon />}
                  title={t.version(version)}
                  description={<span aria-live="polite">{description}</span>}
                />
              </RowCell>
              <RowCell>
                <Inline gap="sm" wrap>
                  {updating ? (
                    <Badge variant="info">{t.badges.updating}</Badge>
                  ) : available ? (
                    <Badge variant="info">{t.badges.available}</Badge>
                  ) : release.status === 'up-to-date' ? (
                    <Badge variant="tag">{t.badges.upToDate}</Badge>
                  ) : null}
                  {available?.notes && !updating && (
                    <TextLink href={available.notes} external muted>
                      {t.notes}
                    </TextLink>
                  )}
                </Inline>
              </RowCell>
              <RowCell>
                <Inline gap="sm" wrap>
                  {available && canWrite && updatable ? (
                    <Button
                      size="sm"
                      loading={updating}
                      disabled={appsBusy}
                      title={appsBusy ? t.appsBusy : undefined}
                      onClick={() => setConfirming(true)}
                    >
                      <ArrowsClockwiseIcon />
                      {updating ? t.updating : t.update(available.version)}
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={check.isPending}
                      disabled={updating}
                      onClick={() => check.mutate()}
                    >
                      <ArrowClockwiseIcon />
                      {t.check}
                    </Button>
                  )}
                </Inline>
              </RowCell>
            </RowColumns>
          </RowListItem>
        </RowList>
        {updating && (
          <Progress
            aria-label={t.progress}
            value={phase === 'idle' ? PHASE_PROGRESS.downloading : PHASE_PROGRESS[phase]}
          />
        )}
        {release.status === 'unavailable' && !updating && (
          <Text muted className="line-clamp-2">
            {release.reason}
          </Text>
        )}
        {available && !updatable && (
          <InlineNote icon={<InfoIcon />}>{t.notUpdatable(available.version)}</InlineNote>
        )}
        {failedUpdate && !updating && (
          <Alert variant="danger">
            <WarningCircleIcon />
            <AlertTitle>{t.rolledBack.title(failedUpdate.to, failedUpdate.from)}</AlertTitle>
            <AlertDescription>
              <p>{t.rolledBack.description}</p>
              {failedUpdate.error && <CodeBlock>{failedUpdate.error}</CodeBlock>}
            </AlertDescription>
          </Alert>
        )}
        {status.data.update.error && !updating && (
          <ErrorAlert title={t.failed} error={new Error(status.data.update.error)} />
        )}
        <ErrorAlert title={t.failed} error={update.error} />
        <ErrorAlert title={t.checkFailed} error={check.error} />
        {available && (
          <ConfirmUpdateDialog
            release={available}
            open={confirming}
            onOpenChange={setConfirming}
            pending={update.isPending}
            onConfirm={() => update.mutate(undefined, { onSettled: () => setConfirming(false) })}
          />
        )}
      </section>
    </Stack>
  );
}
