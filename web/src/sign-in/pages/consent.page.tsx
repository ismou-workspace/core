import { ApiError } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { CORE_INTERACTION_PATHS, type ConsentRequest } from '@ismou-workspace/core-contracts';
import { AppIcon, Avatar, Button, PageState, SignIn, Toasts } from '@ismou-workspace/ui';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { DeviceMobileIcon } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { signOut } from '../../shared/api/sessions.api';
import { appAddress } from '../../shared/apps/app-address';
import { withReturnTo } from '../../shared/session/return-to';
import { CURRENT_SESSION_QUERY_KEY } from '../../shared/session/use-current-session';
import { useMessages } from '../../translations';
import { decideConsent, fetchConsentRequest } from '../api/sign-in.api';
import { Rights } from '../features/permission-families';
import { SilentPage } from '../features/silent-page';

/**
 * The consent screen: an app asks the signed-in account for permissions, the first time or when
 * it asks for new ones; a native client, every time it signs in. Reached through the authorization server's interaction.
 */
export function ConsentPage() {
  const t = useMessages().signIn.consent;
  const navigate = useNavigate();
  const uid = useParams().uid ?? '';
  const request = useQuery({
    queryKey: ['consent', uid],
    queryFn: ({ signal }) => fetchConsentRequest(uid, signal),
    staleTime: Number.POSITIVE_INFINITY,
  });

  if (request.isPending) return <PageState state="loading" />;
  if (request.isError) {
    if (!(request.error instanceof ApiError && request.error.status < 500)) {
      return <SilentPage onRetry={() => void request.refetch()} />;
    }
    return (
      <SignIn
        title={t.expiredTitle}
        sentence={t.expiredText}
        action={t.back}
        onSubmit={() => void navigate(CORE_WEB_PATHS.home)}
      />
    );
  }
  return <ConsentForm uid={uid} request={request.data} />;
}

/** The app, what it receives (and each app it calls), and the account: allowed, or denied. */
function ConsentForm({ uid, request }: { uid: string; request: ConsentRequest }) {
  const t = useMessages().signIn.consent;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { app, account, permissions, newPermissions, types, apps } = request;
  const decide = useMutation({
    mutationFn: (allow: boolean) => decideConsent(uid, allow),
    onSuccess: ({ redirectTo }) => navigateToUrl(redirectTo),
  });
  const another = useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      queryClient.setQueryData(CURRENT_SESSION_QUERY_KEY, { current: null, preferences: null });
      const back = fillPath(CORE_INTERACTION_PATHS.interaction, { uid });
      void navigate(withReturnTo(CORE_WEB_PATHS.signIn, back));
    },
  });

  // Some new, some already given: not a plain first time, nor a sign-in asked again.
  const given = (all: readonly string[], fresh: readonly string[]) =>
    fresh.length > 0 && all.length > fresh.length;
  const more =
    given(permissions, newPermissions) ||
    apps.some((called) => given(called.permissions, called.newPermissions));
  const where =
    app.kind === 'app'
      ? appAddress(app.url)
      : app.device
        ? t.onDevice(app.device, window.location.host)
        : window.location.host;
  // Said while the browser leaves for the app.
  const said = decide.isSuccess
    ? decide.variables
      ? t.allowed(app.name)
      : t.denied(app.name)
    : undefined;

  return (
    <main data-screen data-page className="h-dvh overflow-auto bg-white p-7 phone:px-4">
      <section className="mx-auto flex w-full max-w-130 flex-col items-center gap-4 text-center phone:min-h-full">
        {app.kind === 'app' ? (
          <AppIcon src={app.iconUrl} size={96} />
        ) : (
          <DeviceMobileIcon aria-hidden className="size-24" />
        )}
        <div>
          <h1 className="text-balance text-title">
            {more ? t.needsMore(app.name) : t.wants(app.name)}
          </h1>
          <p className="wrap-anywhere mt-1 text-grey text-small">{where}</p>
        </div>
        <div data-surface className="w-full rounded-box bg-white p-2 text-left shadow-rest">
          <Rights permissions={permissions} newPermissions={newPermissions} types={types} />
          {apps.length > 0 && <h2 className="px-5 pt-4 text-grey text-small">{t.usesApps}</h2>}
          {apps.map((called) => (
            <section key={called.id} aria-label={called.name}>
              <h2 className="flex items-center gap-3 px-5 pt-2 font-medium">
                <AppIcon src={called.iconUrl} size={32} />
                {called.name}
              </h2>
              <Rights
                permissions={called.permissions}
                newPermissions={called.newPermissions}
                types={types}
              />
            </section>
          ))}
        </div>
        <p className="flex items-center justify-center gap-2 text-grey text-small">
          <Avatar
            name={account.name}
            {...(account.avatar.kind === 'file'
              ? { photo: account.avatar.url }
              : { seed: account.avatar.seed })}
            size={32}
          />
          {t.signedInAs(account.name)}
          {' · '}
          <Button variant="bare" size="small" onClick={() => another.mutate()}>
            {t.anotherAccount}
          </Button>
        </p>
        {decide.isError && (
          <p role="alert" className="text-coral-ink">
            {t.failed}
          </p>
        )}
        <div className="grid w-full grid-cols-2 gap-2 phone:sticky phone:bottom-0 phone:mt-auto phone:bg-white phone:py-4">
          <Button
            size="large"
            disabled={decide.isPending || decide.isSuccess}
            onClick={() => decide.mutate(false)}
          >
            {t.deny}
          </Button>
          <Button
            size="large"
            variant="ink"
            busy={decide.isPending && decide.variables}
            disabled={decide.isSuccess}
            onClick={() => decide.mutate(true)}
          >
            {t.allow}
          </Button>
        </div>
      </section>
      <Toasts
        className="-translate-x-1/2 fixed bottom-6 left-1/2"
        toast={said ? { id: 'decision', text: said, duration: 60_000 } : undefined}
        onDismiss={() => {}}
      />
    </main>
  );
}
