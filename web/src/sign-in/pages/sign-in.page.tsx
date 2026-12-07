import { Navigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useReturnTo, withReturnTo } from '../../shared/session/return-to';
import { useMessages } from '../../translations';
import { AuthLayout } from '../features/auth-layout';
import { AuthSwitchLink } from '../features/auth-switch-link';
import { SignInForm } from '../features/sign-in-form';
import { useRegistrationPolicy } from '../features/use-registration-policy';
import { useSignIn } from '../features/use-sign-in';

/**
 * Signing in. With no account yet, there is no one to sign in: the platform is set up on the
 * register page. Creating an account is offered only while sign-up is open.
 */
export function SignInPage() {
  const t = useMessages().signIn.signIn;
  const signIn = useSignIn();
  const policy = useRegistrationPolicy();
  const returnTo = useReturnTo();

  if (policy.data?.mode === 'setup') {
    return <Navigate replace to={withReturnTo(CORE_WEB_PATHS.register, returnTo)} />;
  }

  return (
    <AuthLayout
      heading={t.heading}
      thinking={signIn.isPending}
      footer={
        policy.data?.mode === 'open' && (
          <AuthSwitchLink to={CORE_WEB_PATHS.register} question={t.noAccount} action={t.register} />
        )
      }
    >
      <SignInForm onSubmit={signIn.mutate} pending={signIn.isPending} error={signIn.error} />
    </AuthLayout>
  );
}
