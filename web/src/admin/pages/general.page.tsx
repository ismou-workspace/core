import { PageHeader, Stack } from '@ismou-workspace/ui';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { InvitationSettings } from '../features/general/invitation-settings';
import { SignUpSettings } from '../features/general/sign-up-settings';
import { RestrictedNotice } from '../features/restricted-notice';

/**
 * The workspace's own settings: who may sign up (anyone, or only with an invitation) and the
 * invitation links.
 */
export function GeneralPage() {
  const t = useMessages().admin.general;
  const canRead = useHasPermission('admin:accounts:read');
  const canWrite = useHasPermission('admin:accounts:write');

  return (
    <Stack gap="xl">
      <PageHeader title={t.title} description={t.description} />
      {canRead ? (
        <>
          <SignUpSettings canWrite={canWrite} />
          <InvitationSettings canWrite={canWrite} />
        </>
      ) : (
        <RestrictedNotice description={t.restricted} />
      )}
    </Stack>
  );
}
