import { ErrorAlert, SettingsSection, Skeleton, SwitchField, toast } from '@ismou-workspace/ui';
import { useId } from 'react';
import { useMessages } from '../../../translations';
import { useSetUpdatePolicy, useUpdatePolicy } from './use-marketplace';

/**
 * Whether Ismou installs the apps' patch releases by itself. Minor and major releases, which may
 * ask for more, always wait for an administrator.
 */
export function AutomaticUpdateSettings({ canWrite }: { canWrite: boolean }) {
  const t = useMessages().admin.marketplace.updates;
  const policy = useUpdatePolicy();
  const setPolicy = useSetUpdatePolicy();
  const id = useId();

  return (
    <SettingsSection title={t.title} description={t.description}>
      {policy.isPending ? (
        <Skeleton className="h-10 w-full" />
      ) : policy.isError ? (
        <ErrorAlert title={t.loadFailed} error={policy.error} />
      ) : (
        <SwitchField
          id={id}
          label={t.label}
          description={t.hint}
          checked={policy.data.automatic}
          disabled={!canWrite}
          onCheckedChange={(automatic) =>
            setPolicy.mutate(automatic, {
              onError: (error) => toast.error(t.failed, { description: error.message }),
            })
          }
        />
      )}
    </SettingsSection>
  );
}
