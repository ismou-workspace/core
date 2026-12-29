import type { CoreStatus } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Button,
  Dialog,
  GroupTitle,
  linkStyles,
  Notice,
  PageState,
  SettingGroup,
  SettingRow,
} from '@ismou-workspace/ui';
import { ArrowsClockwiseIcon, HouseLineIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { stepOf, UpdateSteps } from '../features/ismou/update-steps';
import { useCoreUpdate } from '../features/ismou/use-core-update';
import { PageColumn } from '../features/layout/page-column';
import { SettingsState } from '../features/renderer/settings-states';

type Available = Extract<CoreStatus['release'], { status: 'available' }>;

function ConfirmUpdate({
  release,
  onClose,
  onConfirm,
}: {
  release: Available;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useMessages().admin.ismou;
  return (
    <Dialog
      open
      onClose={onClose}
      title={t.confirmTitle(release.version)}
      actions={
        <>
          <Button onClick={onClose}>{t.notNow}</Button>
          <Button variant="ink" onClick={onConfirm}>
            {t.update}
          </Button>
        </>
      }
    >
      <p>{t.confirmText}</p>
      {release.apps.length > 0 && (
        <ul className="grid gap-1">
          {release.apps.map(({ appId, name, updatesTo }) => (
            <li key={appId}>{updatesTo ? t.willUpdate(name) : t.willStop(name)}</li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

function WhatsNew({ release }: { release: Available }) {
  const t = useMessages().admin.ismou;
  const locale = useLocale();
  const lines = release.highlights?.[locale as 'en' | 'fr'] ?? release.highlights?.en ?? [];
  if (!lines.length && !release.notes) return null;
  return (
    <section>
      <GroupTitle>{t.whatsNew}</GroupTitle>
      <ul className="grid gap-1">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {release.notes && (
        <a href={release.notes} target="_blank" rel="noopener" className={linkStyles}>
          {t.notes}
        </a>
      )}
    </section>
  );
}

function Ismou() {
  const t = useMessages().admin.ismou;
  const navigate = useNavigate();
  const writes = useHasPermission('admin:apps:write');
  const { status, target, update, check } = useCoreUpdate();
  const [confirming, setConfirming] = useState(false);

  const data = status.data;
  if (!data) {
    if (status.isPending) return <PageState state="loading" />;
    return <SettingsState state={{ kind: 'broken', onRetry: () => void status.refetch() }} />;
  }
  const { release, lastUpdate } = data;
  const available = release.status === 'available' ? release : undefined;
  const rolledBack = lastUpdate?.outcome === 'rolled-back' && data.version === lastUpdate.from;

  return (
    <>
      {rolledBack && !target && (
        <Notice
          tone="danger"
          title={t.rolledBack(lastUpdate.to)}
          action={{
            label: t.viewLog,
            onAct: () => void navigate(`${CORE_WEB_PATHS.adminActivity}?app=core`),
          }}
        >
          {t.rolledBackText(lastUpdate.from)}
        </Notice>
      )}
      {data.update.error && !target && (
        <Notice tone="danger" title={t.notUpdated}>
          {data.update.error}
        </Notice>
      )}
      {!data.updatable && (
        <Notice tone="warning" title={t.cannot}>
          {data.reason}
        </Notice>
      )}
      <SettingGroup label={t.currentVersion}>
        <SettingRow
          media={{ icon: HouseLineIcon }}
          title={t.name(data.version)}
          detail={
            available
              ? t.available(available.version)
              : release.status === 'unavailable'
                ? release.reason
                : t.upToDate
          }
          end={
            !target && available && data.updatable && writes ? (
              <Button
                variant="ink"
                size="small"
                busy={update.isPending}
                onClick={() => setConfirming(true)}
              >
                {t.update}
              </Button>
            ) : undefined
          }
        />
        {!target && (
          <SettingRow
            media={{ icon: ArrowsClockwiseIcon }}
            title={t.check}
            {...(check.isSuccess && { detail: t.checkedNow })}
            disabled={check.isPending}
            onAct={() => check.mutate()}
          />
        )}
      </SettingGroup>
      {target && <UpdateSteps at={stepOf(data, target, status.isError)} />}
      {available && <WhatsNew release={available} />}
      {confirming && available && (
        <ConfirmUpdate
          release={available}
          onClose={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            update.mutate();
          }}
        />
      )}
    </>
  );
}

export function IsmouPage() {
  const t = useMessages().admin.ismou;
  if (!useHasPermission('admin:apps:read')) {
    return <SettingsState state={{ kind: 'noRight', right: 'admin:apps:read' }} />;
  }
  return (
    <PageColumn title={t.title} trail="admin">
      <Ismou />
    </PageColumn>
  );
}
