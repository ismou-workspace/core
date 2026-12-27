import { PageHeader, Stack, TabNav, TabNavItem } from '@ismou-workspace/ui';
import type * as React from 'react';
import { Link, useLocation } from 'react-router';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';

/** The settings' page: its header, a tab for each part the account may read, then the part shown. */
export function SettingsFrame({ children }: { children: React.ReactNode }) {
  const t = useMessages().admin.settings;
  const { pathname } = useLocation();
  const tabs = [
    {
      to: CORE_WEB_PATHS.settings,
      label: t.signUpTab,
      shown: useHasPermission('admin:accounts:read'),
    },
    {
      to: CORE_WEB_PATHS.appSettings,
      label: t.appsTab,
      shown: useHasPermission('admin:apps:read'),
    },
    {
      to: CORE_WEB_PATHS.artemisSettings,
      label: t.artemisTab,
      shown: useHasPermission('admin:apps:write'),
    },
  ].filter(({ shown }) => shown);

  return (
    <Stack gap="xl">
      <Stack gap="md">
        <PageHeader title={t.title} description={t.description} />
        {tabs.length > 1 && (
          <TabNav label={t.tabs}>
            {tabs.map(({ to, label }) => (
              <TabNavItem key={to} asChild active={pathname === to}>
                <Link to={to}>{label}</Link>
              </TabNavItem>
            ))}
          </TabNav>
        )}
      </Stack>
      {children}
    </Stack>
  );
}
