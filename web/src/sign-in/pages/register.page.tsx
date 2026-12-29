import { ApiError } from '@ismou-workspace/app-client';
import { INVITATION_PARAM, type RegistrationPolicy } from '@ismou-workspace/core-contracts';
import { Field, linkStyles, PageState, SignIn } from '@ismou-workspace/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useReturnTo, withReturnTo } from '../../shared/session/return-to';
import { useCurrentSession } from '../../shared/session/use-current-session';
import { useMessages } from '../../translations';
import { fetchRegistrationPolicy, register } from '../api/sign-in.api';
import { PasswordField, useCheck } from '../features/fields';
import { Leave } from '../features/leave';
import { SilentPage } from '../features/silent-page';
import { useArrive } from '../features/use-leave';

/**
 * Creating an account. The first one sets the platform up and administers it. Then anyone may
 * sign up while an administrator opened sign-up; otherwise only with an invitation link.
 */
export function RegisterPage() {
  const t = useMessages().signIn;
  const [params] = useSearchParams();
  const token = params.get(INVITATION_PARAM);
  const returnTo = useReturnTo();
  const navigate = useNavigate();
  const session = useCurrentSession();
  const policy = useQuery({
    queryKey: ['registration-policy', token],
    queryFn: ({ signal }) => fetchRegistrationPolicy(token, signal),
  });
  // Kept while creating: the session it opens isn't a reason to leave.
  const [creating, setCreating] = useState(false);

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
  if (session.data.current && !creating) return <Leave to={returnTo ?? CORE_WEB_PATHS.home} />;

  const { mode, invitation } = policy.data;
  if (mode === 'invitation' && !(token && invitation)) {
    const words = token ? t.register.expired : t.register.closed;
    return (
      <SignIn
        title={words.title}
        sentence={words.sentence}
        action={t.signIn.action}
        onSubmit={() => void navigate(withReturnTo(CORE_WEB_PATHS.signIn, returnTo))}
      />
    );
  }

  return (
    <RegisterForm
      mode={mode === 'setup' ? 'setup' : invitation ? 'invited' : 'open'}
      invitation={mode === 'setup' ? null : invitation}
      token={mode === 'setup' ? null : token}
      returnTo={returnTo}
      onCreating={setCreating}
    />
  );
}

interface RegisterFormProps {
  mode: 'setup' | 'open' | 'invited';
  invitation: RegistrationPolicy['invitation'];
  token: string | null;
  returnTo: string | null;
  onCreating: (creating: boolean) => void;
}

function RegisterForm({ mode, invitation, token, returnTo, onCreating }: RegisterFormProps) {
  const t = useMessages().signIn;
  const check = useCheck();
  const arrive = useArrive();
  const [name, setName] = useState(invitation?.name ?? '');
  const [email, setEmail] = useState(invitation?.email ?? '');
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState<{ name?: string; email?: string; password?: string }>({});
  const create = useMutation({
    mutationFn: register,
    onError: () => onCreating(false),
    onSuccess: (created) => {
      if (mode === 'setup') return arrive(created, CORE_WEB_PATHS.setupArtemis);
      arrive(
        created,
        returnTo ?? CORE_WEB_PATHS.home,
        mode === 'invited'
          ? { kind: 'welcome', name: created.current?.account.name ?? name }
          : { kind: 'accountReady' },
      );
    },
  });

  const invited = t.register.invited;
  const words =
    mode === 'invited'
      ? {
          title: invited.title(invitation?.name ?? null),
          sentence: invited.sentence(invitation?.invitedBy ?? null),
          action: invited.action,
        }
      : t.register[mode];
  const taken = create.error instanceof ApiError && create.error.status === 409;
  const failure = create.error && !taken ? t.errors.silent : undefined;

  return (
    <SignIn
      title={words.title}
      sentence={words.sentence}
      action={create.isPending ? t.busy : words.action}
      busy={create.isPending}
      {...(mode === 'setup' && { step: 1 as const })}
      onSubmit={() => {
        const found = {
          name: check.name(name),
          email: check.email(email),
          password: check.newPassword(password),
        };
        setWrong(found);
        if (found.name || found.email || found.password) return;
        onCreating(true);
        create.mutate({ name, email, password, ...(token && { invitation: token }) });
      }}
      footer={
        mode !== 'setup' && (
          <p className="text-center">
            <Link to={withReturnTo(CORE_WEB_PATHS.signIn, returnTo)} className={linkStyles}>
              {t.register.haveAccount}
            </Link>
          </p>
        )
      }
    >
      <Field
        label={mode === 'setup' ? t.firstName : t.name}
        autoComplete="name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={wrong.name}
      />
      <Field
        label={t.email}
        autoComplete="username"
        inputMode="email"
        value={email}
        readOnly={Boolean(invitation?.email)}
        {...(invitation?.email && { help: invited.thisAddress })}
        onChange={(event) => setEmail(event.target.value)}
        error={taken ? t.errors.emailTaken : wrong.email}
      />
      <PasswordField
        label={t.password}
        autoComplete="new-password"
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
