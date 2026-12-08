import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { RestrictedNotice } from '../features/restricted-notice';
import { InvitationSettings } from '../features/settings/invitation-settings';
import { SettingsFrame } from '../features/settings/settings-frame';
import { SignUpSettings } from '../features/settings/sign-up-settings';
import { useSignUpSetting } from '../features/settings/use-sign-up';

/**
 * Settings › Sign-up: whether anyone may sign up and, while only invited people may, the
 * invitation links.
 */
export function SignUpSettingsPage() {
  const t = useMessages().admin.settings;
  const canRead = useHasPermission('admin:accounts:read');
  const canWrite = useHasPermission('admin:accounts:write');
  const signUp = useSignUpSetting({ enabled: canRead });

  return (
    <SettingsFrame>
      {canRead ? (
        <>
          <SignUpSettings canWrite={canWrite} />
          {signUp.data?.open === false && <InvitationSettings canWrite={canWrite} />}
        </>
      ) : (
        <RestrictedNotice description={t.restricted} />
      )}
    </SettingsFrame>
  );
}
