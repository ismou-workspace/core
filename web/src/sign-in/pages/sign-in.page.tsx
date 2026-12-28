import { ApiError } from '@ismou-workspace/app-client';
import { Button, Field, linkStyles, PageState, SignIn } from '@ismou-workspace/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useReturnTo, withReturnTo } from '../../shared/session/return-to';
import { useCurrentSession } from '../../shared/session/use-current-session';
import { useMessages } from '../../translations';
import { fetchRegistrationPolicy, signIn, TooManyTries } from '../api/sign-in.api';
import { PasswordField, useCheck } from '../features/fields';
import { Leave } from '../features/leave';
import { SilentPage } from '../features/silent-page';
import { useArrive } from '../features/use-leave';

/**
 * Signing in. With no account yet, there is no one to sign in: the platform is set up on the
 * register page. Creating an account is offered only while sign-up is open.
 */
export function SignInPage() {
  const t = useMessages().signIn;
  const check = useCheck();
  const returnTo = useReturnTo();
  const arrive = useArrive();
  const session = useCurrentSession();
  const policy = useQuery({
    queryKey: ['registration-policy', null],
    queryFn: ({ signal }) => fetchRegistrationPolicy(null, signal),
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState<{ email?: string; password?: string }>({});
  const [forgot, setForgot] = useState(false);
  const submit = useMutation({
    mutationFn: signIn,
    onSuccess: (signedIn) => {
      const name = signedIn.current?.account.name ?? '';
      arrive(signedIn, returnTo ?? CORE_WEB_PATHS.home, { kind: 'welcomeBack', name });
    },
  });

  if (session.isPending || policy.isPending) return <PageState state="loading" />;
  if (session.isError || policy.isError) {
    return (
      <SilentPage
        onRetry={() => {
          void session.refetch();
          void policy.refetch();
        }}
      />
    );
  }
  // Someone signed in already goes on.
  if (session.data.current && submit.isIdle) {
    return <Leave to={returnTo ?? CORE_WEB_PATHS.home} />;
  }
  if (policy.data.mode === 'setup') {
    return <Navigate replace to={withReturnTo(CORE_WEB_PATHS.register, returnTo)} />;
  }

  const failure = submit.error
    ? submit.error instanceof TooManyTries
      ? t.errors.tooManyTries(submit.error.minutes)
      : submit.error instanceof ApiError && submit.error.status === 401
        ? t.errors.incorrect
        : t.errors.silent
    : undefined;

  return (
    <SignIn
      title={t.signIn.title}
      action={submit.isPending ? t.busy : t.signIn.action}
      busy={submit.isPending}
      onSubmit={() => {
        const found = { email: check.email(email), password: check.password(password) };
        setWrong(found);
        if (!found.email && !found.password) submit.mutate({ email, password });
      }}
      footer={
        <div className="grid justify-items-center gap-2">
          <Button
            variant="bare"
            size="small"
            aria-expanded={forgot}
            onClick={() => setForgot(true)}
          >
            {t.signIn.forgot}
          </Button>
          {forgot && <p className="text-grey text-small">{t.signIn.forgotAnswer}</p>}
          {policy.data.mode === 'open' && (
            <Link to={withReturnTo(CORE_WEB_PATHS.register, returnTo)} className={linkStyles}>
              {t.signIn.create}
            </Link>
          )}
        </div>
      }
    >
      <Field
        label={t.email}
        autoComplete="username"
        inputMode="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={wrong.email}
      />
      <PasswordField
        label={t.password}
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={wrong.password}
      />
      {failure && (
        <p role="alert" className="text-center text-coral-ink">
          {failure}
        </p>
      )}
    </SignIn>
  );
}
