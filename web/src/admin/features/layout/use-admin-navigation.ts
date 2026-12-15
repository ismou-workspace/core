import { useTranslator } from '@ismou-workspace/web-kit';
import {
  GearSixIcon,
  ScrollIcon,
  SquaresFourIcon,
  StorefrontIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { CORE_WEB_PATHS } from '../../../app.paths';
import type { CoreNavigationItem } from '../../../shared/frame/core-navigation';
import { useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';

/** The Admin sidebar, limited to the pages the signed-in account may open. */
export function useAdminNavigation(): CoreNavigationItem[] {
  const translator = useTranslator();
  const t = useMessages().admin.navigation;
  const canReadAccounts = useHasPermission('admin:accounts:read');
  const canReadApps = useHasPermission('admin:apps:read');
  const canReadLogs = useHasPermission('admin:logs:read');

  const items: CoreNavigationItem[] = [];
  if (canReadAccounts) {
    items.push({
      to: CORE_WEB_PATHS.accounts,
      label: translator.entity('account', 2),
      icon: UsersIcon,
    });
  }
  if (canReadApps) {
    items.push({
      to: CORE_WEB_PATHS.apps,
      label: translator.entity('app', 2),
      icon: SquaresFourIcon,
    });
    items.push({ to: CORE_WEB_PATHS.marketplace, label: t.marketplace, icon: StorefrontIcon });
  }
  if (canReadAccounts || canReadApps) {
    items.push({
      // Its first tab the account may open.
      to: canReadAccounts ? CORE_WEB_PATHS.settings : CORE_WEB_PATHS.appSettings,
      label: t.settings,
      icon: GearSixIcon,
      section: CORE_WEB_PATHS.settings,
      footer: true,
    });
  }
  if (canReadLogs) {
    items.push({ to: CORE_WEB_PATHS.logs, label: t.logs, icon: ScrollIcon });
  }
  return items;
}
