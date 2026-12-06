import { CORE_BRAND_ICON_PATHS, type LauncherEntry } from '@ismou-workspace/contracts';
import { AppFrame, type PaletteColor, SearchBox, useFavicon } from '@ismou-workspace/ui';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { useMessages } from '../../translations';
import { PageSearchContext } from '../search/use-page-search';
import { CoreAccountMenu } from './core-account-menu';
import { CoreAppSwitcher } from './core-app-switcher';
import { CoreNavigation, type CoreNavigationItem } from './core-navigation';
import { useRouteSearch } from './use-route-search';

/** The interfaces the core web client hosts, each looking like an app of its own. */
export type CoreInterface = Exclude<LauncherEntry['kind'], 'app'>;

export interface CoreFrameProps {
  interface: CoreInterface;
  appIcon: ReactNode;
  appName: string;
  /** The primary colour of the interface, applied to the whole document while it is shown. */
  primary: PaletteColor;
  /** Where the brand cell leads. */
  home: string;
  navigation: readonly CoreNavigationItem[];
  /** Names the version of Ismou at the bottom of the sidebar, instead of crediting it. */
  showVersion?: boolean;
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
 * Frame of every signed-in page of an interface: its brand and sidebar, the topbar search of
 * the page listing something, the app switcher and the account menu.
 */
export function CoreFrame({
  interface: coreInterface,
  appIcon,
  appName,
  primary,
  home,
  navigation,
  showVersion = false,
}: CoreFrameProps) {
  const t = useMessages().frame;
  const { pathname } = useLocation();
  const searches = useRouteSearch();
  useInterfaceBranding(coreInterface, primary);

  // The query belongs to the page it was typed on: moving to another page starts afresh.
  const [search, setSearch] = useState({ pathname, query: '' });
  const query = search.pathname === pathname ? search.query : '';
  const pageSearch = useMemo(
    () => ({ query, setQuery: (next: string) => setSearch({ pathname, query: next }) }),
    [pathname, query],
  );
  const searchLabel = searches && t.search[searches];

  return (
    <AppFrame
      appIcon={appIcon}
      appName={appName}
      brandLink={<Link to={home} />}
      navigation={<CoreNavigation label={appName} items={navigation} />}
      version={showVersion ? import.meta.env.ISMOU_VERSION : undefined}
      search={
        searchLabel && (
          <SearchBox
            value={query}
            onValueChange={pageSearch.setQuery}
            placeholder={searchLabel}
            label={searchLabel}
            className="max-w-md"
          />
        )
      }
      actions={<CoreAppSwitcher current={coreInterface} />}
      account={<CoreAccountMenu />}
    >
      <PageSearchContext.Provider value={pageSearch}>
        <Outlet />
      </PageSearchContext.Provider>
    </AppFrame>
  );
}
