import type { Locale } from '@ismou-workspace/contracts';
import { detectLocale } from '@ismou-workspace/translations';
import { LocaleProvider } from '@ismou-workspace/translations/react';
import type { ReactNode } from 'react';
import { Outlet } from 'react-router';
import { useCurrentSession } from './use-current-session';

/** The signed-in account's language; signed out (sign-in, registration), the browser's. */
function useCoreLocale(): Locale {
  const session = useCurrentSession();
  return session.data?.preferences?.locale ?? detectLocale(navigator.languages);
}

/**
 * Speaks the core's language to `children`: for what the router renders in place of the root
 * route (its error page, its loading screen), outside `CoreLocaleRoute`.
 */
export function CoreLocale({ children }: { children: ReactNode }) {
  return <LocaleProvider locale={useCoreLocale()}>{children}</LocaleProvider>;
}

/** The root of the core's pages: they speak the account's language (see `useCoreLocale`). */
export function CoreLocaleRoute() {
  return (
    <CoreLocale>
      <Outlet />
    </CoreLocale>
  );
}
