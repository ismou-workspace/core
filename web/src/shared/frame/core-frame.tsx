import type { LauncherEntry } from '@ismou-workspace/contracts';
import { CORE_BRAND_ICON_PATHS } from '@ismou-workspace/core-contracts';
import { AppFrame, type PaletteColor, useFavicon } from '@ismou-workspace/ui';
import { type ReactNode, useEffect } from 'react';
import { Link, Outlet } from 'react-router';
import { CoreAccountMenu } from './core-account-menu';
import { useAppSwitcherEntries } from './core-app-switcher';
import { CoreNavigation, type CoreNavigationItem } from './core-navigation';

/** The interfaces the core web client hosts, each looking like an app of its own. */
export type CoreInterface = Exclude<LauncherEntry['kind'], 'app'>;

export interface CoreFrameProps {
  interface: CoreInterface;
  appIcon: ReactNode;
  appName: string;
  /** The primary colour of the interface, applied to the whole document while it is shown. */
  primary: PaletteColor;
  /** Where the brand leads while the app switcher has nothing to list. */
  home: string;
  navigation: readonly CoreNavigationItem[];
  /** The interface's main action, at the head of the sidebar on every page: a `MainAction`. */
  action?: ReactNode;
  /** The search across the interface, under its name: a `SearchPalette`. None for Account. */
  search?: ReactNode;
  /** Names the version of Ismou at the bottom of the sidebar, instead of crediting it. */
  showVersion?: boolean;
  /** The page shown, e.g. the router's path: when it changes, the page enters (see `pageDirection`). */
  pageKey?: string;
  /** Which way the page enters: `forward` (default) from the right, `back` from the left. */
  pageDirection?: 'forward' | 'back';
}

/**
 * Brands the browser tab and the document as the interface: favicon and primary colour (on
 * `<html>`, so dialogs and menus rendered in portals take it too). `AppFrame` titles the tab.
 */
function useInterfaceBranding(coreInterface: CoreInterface, primary: PaletteColor) {
  useFavicon(CORE_BRAND_ICON_PATHS[coreInterface]);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.primary = primary;
    return () => {
      delete root.dataset.primary;
    };
  }, [primary]);
}

/**
 * Frame of every signed-in page of an interface: its name (opening the app switcher), its
 * search, its sidebar and the account.
 */
export function CoreFrame({
  interface: coreInterface,
  appIcon,
  appName,
  primary,
  home,
  navigation,
  action,
  search,
  showVersion = false,
  pageKey,
  pageDirection,
}: CoreFrameProps) {
  const apps = useAppSwitcherEntries(coreInterface);
  useInterfaceBranding(coreInterface, primary);
  const pinned = navigation.filter((item) => item.footer);
  const listed = navigation.filter((item) => !item.footer);

  return (
    <AppFrame
      appIcon={appIcon}
      appName={appName}
      apps={apps}
      brandLink={<Link to={home} />}
      navigation={<CoreNavigation label={appName} items={listed} />}
      sidebarFooter={
        pinned.length > 0 ? <CoreNavigation label={appName} items={pinned} /> : undefined
      }
      version={showVersion ? import.meta.env.ISMOU_VERSION : undefined}
      action={action}
      search={search}
      account={<CoreAccountMenu />}
      pageKey={pageKey}
      pageDirection={pageDirection}
    >
      <Outlet />
    </AppFrame>
  );
}
