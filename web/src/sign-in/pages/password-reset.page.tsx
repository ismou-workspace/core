import { ApiError } from '@ismou-workspace/app-client';
import { PageState, SignIn } from '@ismou-workspace/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { completeReset, lookUpReset } from '../api/sign-in.api';
import { PasswordField, useCheck } from '../features/fields';
import { SilentPage } from '../features/silent-page';
import { useArrive } from '../features/use-leave';

/** A 4xx: the link says nothing more, whatever is wrong with it. */
const refused = (error: unknown) => error instanceof ApiError && error.status < 500;

/** The page of a reset link: its token is in the fragment, which never reaches a server. */
export function PasswordResetPage() {
  const t = useMessages().signIn;
  const check = useCheck();
  const navigate = useNavigate();
  const arrive = useArrive();
  const token = useLocation().hash.slice(1);
  const [password, setPassword] = useState('');
  const [wrong, setWrong] = useState<string>();
  const link = useQuery({
    queryKey: ['password-reset', token],
    queryFn: ({ signal }) => lookUpReset(token, signal),
    enabled: token !== '',
  });
  const save = useMutation({
    mutationFn: completeReset,
    onSuccess: (session) =>
      arrive(session, CORE_WEB_PATHS.home, {
        kind: 'welcomeBack',
        name: session.current?.account.name ?? '',
      }),
  });

  if (token === '' || refused(link.error) || refused(save.error)) {
    return (
      <SignIn
        title={t.reset.expiredTitle}
        sentence={t.reset.expiredSentence}
        action={t.reset.signIn}
        onSubmit={() => void navigate(CORE_WEB_PATHS.signIn)}
      />
    );
  }
  if (link.isPending) return <PageState state="loading" />;
  if (link.isError) return <SilentPage onRetry={() => void link.refetch()} />;

  return (
    <SignIn
      title={t.reset.title}
      sentence={t.reset.sentence(link.data.email)}
      action={save.isPending ? t.busy : t.reset.action}
      busy={save.isPending}
      onSubmit={() => {
        const found = check.newPassword(password);
        setWrong(found);
        if (!found) save.mutate({ token, password });
      }}
    >
      <PasswordField
        label={t.password}
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={wrong}
      />
      {save.isError && (
        <p role="alert" className="text-center text-coral-ink">
          {t.errors.silent}
        </p>
      )}
    </SignIn>
  );
}
