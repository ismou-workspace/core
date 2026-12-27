import { setAppTransport } from '@ismou-workspace/app-client';
import { coreTransport, HostSessionProvider } from '@ismou-workspace/app-react';
import { type AccountPreferences, isDelegablePermission } from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { detectLocale } from '@ismou-workspace/translations';
import { type ReactNode, useMemo } from 'react';

// The platform's components reach the core's own paths, where an app's reach its relay.
setAppTransport(coreTransport);

export interface ArtemisSessionProps {
  current: AccountWithPermissions;
  preferences: AccountPreferences | null | undefined;
  children: ReactNode;
}

/**
 * The signed-in account as the platform's components read it (the entity picker, live updates,
 * what the page tells Artemis): the core's own session.
 */
export function ArtemisSession({ current, preferences, children }: ArtemisSessionProps) {
  const session = useMemo(
    () => ({
      status: 'authenticated' as const,
      appId: 'artemis',
      account: current.account,
      permissions: current.permissions.filter(isDelegablePermission),
      preferences: preferences ?? { locale: detectLocale(navigator.languages) },
      administrator: current.permissions.includes('admin:apps:write'),
      coreUrl: window.location.origin,
    }),
    [current, preferences],
  );
  return <HostSessionProvider session={session}>{children}</HostSessionProvider>;
}
