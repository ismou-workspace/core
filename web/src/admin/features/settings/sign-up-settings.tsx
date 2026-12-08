import { ErrorAlert, SettingsSection, Skeleton, SwitchField, toast } from '@ismou-workspace/ui';
import { useId } from 'react';
import { useMessages } from '../../../translations';
import { useSetSignUpOpen, useSignUpSetting } from './use-sign-up';

/** Whether anyone may sign up, or only those given an invitation: applied as soon as switched. */
export function SignUpSettings({ canWrite }: { canWrite: boolean }) {
  const t = useMessages().admin.settings.signUp;
  const setting = useSignUpSetting();
  const setOpen = useSetSignUpOpen();
  const id = useId();

  return (
    <SettingsSection title={t.title} description={t.description}>
      {setting.isPending ? (
        <Skeleton className="h-10 w-full" />
      ) : setting.isError ? (
        <ErrorAlert title={t.loadFailed} error={setting.error} />
      ) : (
        <SwitchField
          id={id}
          label={t.label}
          description={setting.data.open ? t.openHint : t.closedHint}
          checked={setting.data.open}
          disabled={!canWrite}
          onCheckedChange={(open) =>
            setOpen.mutate(open, {
              onError: (error) => toast.error(t.failed, { description: error.message }),
            })
          }
        />
      )}
    </SettingsSection>
  );
}
