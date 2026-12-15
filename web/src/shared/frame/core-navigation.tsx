import { SidebarNav, SidebarNavItem, SidebarNavSection } from '@ismou-workspace/ui';
import type { Icon } from '@phosphor-icons/react';
import { Link, useLocation } from 'react-router';

export interface CoreNavigationItem {
  to: string;
  label: string;
  icon: Icon;
  /** The address its pages share, when it has several (tabs): any of them marks it. */
  section?: string;
  /** Pinned at the bottom of the sidebar, above the account (the settings), not in the list. */
  footer?: boolean;
}

export interface CoreNavigationProps {
  /** Accessible name of the sidebar, e.g. the interface's name. */
  label: string;
  items: readonly CoreNavigationItem[];
}

/** The sidebar of an interface, the current page marked. */
export function CoreNavigation({ label, items }: CoreNavigationProps) {
  const { pathname } = useLocation();

  return (
    <SidebarNav label={label}>
      <SidebarNavSection>
        {items.map(({ to, label: itemLabel, icon: Icon, section }) => (
          <SidebarNavItem
            key={to}
            asChild
            icon={<Icon />}
            active={
              pathname === to ||
              (section !== undefined &&
                (pathname === section || pathname.startsWith(`${section}/`)))
            }
          >
            <Link to={to}>{itemLabel}</Link>
          </SidebarNavItem>
        ))}
      </SidebarNavSection>
    </SidebarNav>
  );
}
