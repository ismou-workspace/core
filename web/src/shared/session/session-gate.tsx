import { type AuthenticatedAppSessionState, HostSessionProvider } from '@ismou-workspace/app-react';
import { type AccountPreferences, DelegablePermissionSchema } from '@ismou-workspace/contracts';
import { type AccountWithPermissions, CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { PageState } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { usePushSync } from '../notifications/use-push-subscription';
import { Arrival } from './arrival';
import { withReturnTo } from './return-to';
import { CurrentAccountContext } from './use-current-account';
import { useCurrentSession } from './use-current-session';

/**
 * The platform's components (toasts, Undo, live updates, the keyboard) as apps have them, for a
 * page of the core signed in to.
 */
export function SignedInSession({
  current,
  preferences,
  live,
  children,
}: {
  current: AccountWithPermissions;
  preferences: AccountPreferences;
  live?: boolean;
  children: ReactNode;
}) {
  const hostSession: AuthenticatedAppSessionState = {
    status: 'authenticated',
    appId: CORE_SETTINGS_APP_ID,
    account: current.account,
    permissions: current.permissions.flatMap((permission) => {
      const delegable = DelegablePermissionSchema.safeParse(permission);
      return delegable.success ? [delegable.data] : [];
    }),
    preferences,
    administrator: current.permissions.includes('admin:apps:write'),
    coreUrl: window.location.origin,
  };
  return (
    <CurrentAccountContext.Provider value={current}>
      <HostSessionProvider session={hostSession} {...(live !== undefined && { live })}>
        {children}
      </HostSessionProvider>
    </CurrentAccountContext.Provider>
  );
}

/** Renders nested pages for a signed-in account; sends anyone else to sign in. */
export function SessionGate() {
  const session = useCurrentSession();
  const { pathname, search } = useLocation();
  usePushSync(session.data?.preferences?.notifications ?? 'none');

  if (session.isPending) return <PageState state="loading" />;
  if (session.isError) {
    return <PageState state="broken" action={{ onAct: () => void session.refetch() }} />;
  }

  const { current, preferences } = session.data;
  if (!current || !preferences) {
    return <Navigate replace to={withReturnTo(CORE_WEB_PATHS.signIn, `${pathname}${search}`)} />;
  }

  return (
    <SignedInSession current={current} preferences={preferences}>
      <Arrival />
      <Outlet />
    </SignedInSession>
  );
}
