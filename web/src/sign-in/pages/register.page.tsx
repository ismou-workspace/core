import {
  Alert,
  AlertDescription,
  AlertTitle,
  ErrorAlert,
  Spinner,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { AuthLayout } from '../features/auth-layout';
import { AuthSwitchLink } from '../features/auth-switch-link';
import { RegisterForm } from '../features/register-form';
import { useRegister } from '../features/use-register';
import { useInvitationToken, useRegistrationPolicy } from '../features/use-registration-policy';

/**
 * Creating an account. The first one sets the platform up and administers it. Then anyone may
 * sign up while an administrator opened sign-up; otherwise only with an invitation link.
 */
export function RegisterPage() {
  const t = useMessages().signIn.register;
  const token = useInvitationToken();
  const policy = useRegistrationPolicy(token);
  const register = useRegister();
  const signInLink = (
    <AuthSwitchLink to={CORE_WEB_PATHS.signIn} question={t.hasAccount} action={t.signIn} />
  );

  if (policy.isPending || policy.isError) {
    return (
      <AuthLayout heading={t.heading} thinking={policy.isPending}>
        {policy.isPending ? (
          <Spinner aria-label={t.loading} />
        ) : (
          <ErrorAlert title={t.loadFailed} error={policy.error} />
        )}
      </AuthLayout>
    );
  }

  const { mode, invitation } = policy.data;

  if (mode === 'setup') {
    return (
      <AuthLayout heading={t.setup.heading} slogan={t.setup.slogan} thinking={register.isPending}>
        <Stack gap="lg">
          <Text muted>{t.setup.description}</Text>
          <RegisterForm
            onSubmit={register.mutate}
            pending={register.isPending}
            error={register.error}
            submitLabel={t.setup.submit}
          />
        </Stack>
      </AuthLayout>
    );
  }

  if (mode === 'invitation' && !(token && invitation)) {
    const closed = token ? t.invalidInvitation : t.closed;
    return (
      <AuthLayout heading={t.heading} thinking={false} footer={signInLink}>
        <Alert variant="info">
          <AlertTitle>{closed.title}</AlertTitle>
          <AlertDescription>{closed.description}</AlertDescription>
        </Alert>
      </AuthLayout>
    );
  }

  // Open sign-up, or a valid invitation (which open sign-up doesn't need).
  const invited =
    mode === 'invitation' && token && invitation ? { token, email: invitation.email } : undefined;
  return (
    <AuthLayout heading={t.heading} thinking={register.isPending} footer={signInLink}>
      <Stack gap="lg">
        {invited && <Text muted>{t.invited}</Text>}
        <RegisterForm
          onSubmit={register.mutate}
          pending={register.isPending}
          error={register.error}
          invitation={invited}
        />
      </Stack>
    </AuthLayout>
  );
}
