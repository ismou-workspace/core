import { useUndoable } from '@ismou-workspace/app-react';
import type { EntityTypeDefinition } from '@ismou-workspace/contracts';
import type { AppCapabilities, EnrolledApp } from '@ismou-workspace/core-contracts';
import { type UpdateChange, UpdateReview } from '@ismou-workspace/ui';
import { ShieldCheckIcon } from '@phosphor-icons/react';
import { useMutation } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { usePermissionText } from '../../../shared/permissions/use-permission-groups';
import { useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { approveUpdate, declineUpdate } from '../../api/admin.api';
import { useAppsChanged, useEnrolledApps } from '../../api/use-admin';

const REVIEW_PARAM = 'review';

function added<Value>(now: readonly Value[], next: readonly Value[]) {
  return next.filter((value) => !now.includes(value));
}

/** What the pending manifest changes, one line for each kind of change. */
function changesOf(
  app: AppCapabilities,
  pending: AppCapabilities,
  words: ReturnType<typeof useMessages>['admin']['review'],
): UpdateChange[] {
  const typeIds = (types: readonly EntityTypeDefinition[]) => types.map(({ id }) => id);
  const operations = (provides: AppCapabilities['provides']) =>
    Object.entries(provides).flatMap(([type, { operations: names }]) =>
      names.map((name) => `${type}: ${name}`),
    );
  const lines: [string, string[]][] = [
    [words.types, added(typeIds(app.types), typeIds(pending.types))],
    [words.operations, added(operations(app.provides), operations(pending.provides))],
    [words.opens, added(Object.keys(app.opens), Object.keys(pending.opens))],
    [words.settings, added(app.settings?.scopes ?? [], pending.settings?.scopes ?? [])],
    [
      words.commands,
      added(
        app.commands.map(({ id }) => id),
        pending.commands.map(({ id }) => id),
      ),
    ],
  ];
  return [
    ...(app.url !== pending.url ? [{ label: words.address, from: app.url, to: pending.url }] : []),
    ...lines
      .filter(([, values]) => values.length)
      .map(([label, values]) => ({ label, to: values.join(', ') })),
  ];
}

function Review({
  app,
  pending,
  onClose,
}: {
  app: EnrolledApp;
  pending: AppCapabilities;
  onClose: () => void;
}) {
  const t = useMessages().admin.review;
  const text = usePermissionText(pending.types);
  const changed = useAppsChanged();
  const { done } = useUndoable();
  const answer = useMutation({
    mutationFn: async (approve: boolean) => {
      if (approve) await approveUpdate(app.id);
      else await declineUpdate(app.id);
    },
    onSuccess: async (_, approve) => {
      done({ message: approve ? t.updated(app.name) : t.declined });
      onClose();
      await changed();
    },
    onError: () => done({ message: t.failed }),
  });
  return (
    <UpdateReview
      open
      onClose={onClose}
      appName={app.name}
      changes={changesOf(app, pending, t)}
      added={added(app.permissions, pending.permissions).map((permission) => {
        const { label, description } = text(permission);
        return { id: permission, label, description, icon: ShieldCheckIcon };
      })}
      onAccept={() => answer.mutate(true)}
      onDeny={() => answer.mutate(false)}
      busy={answer.isPending}
    />
  );
}

/** `?review`: the update an app waits on. Closing answers nothing: the app keeps its rights. */
export function UpdateReviewDialog({ appId }: { appId: string }) {
  const writes = useHasPermission('admin:apps:write');
  const [search, setSearch] = useSearchParams();
  const asked = search.has(REVIEW_PARAM) && writes;
  const app = useEnrolledApps(asked).data?.apps.find(({ id }) => id === appId);
  if (!asked || !app?.pendingUpdate) return null;
  const close = () =>
    setSearch(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete(REVIEW_PARAM);
        return next;
      },
      { replace: true },
    );
  return <Review app={app} pending={app.pendingUpdate} onClose={close} />;
}
