import type { LauncherEntry } from '@ismou-workspace/contracts';
import {
  AccountAppIcon,
  AdminAppIcon,
  AppSwitcher,
  type AppSwitcherEntry,
} from '@ismou-workspace/ui';
import type { CoreInterface } from './core-frame';
import { useLauncher } from './use-launcher';

/** The core's own interfaces get their painted mark; apps get the icon they serve. */
function EntryIcon({ entry }: { entry: LauncherEntry }) {
  if (entry.kind === 'account') return <AccountAppIcon size="lg" />;
  if (entry.kind === 'admin') return <AdminAppIcon size="lg" />;
  return <img src={entry.iconUrl} alt="" className="size-12" />;
}

export interface CoreAppSwitcherProps {
  /** The interface being used, marked as current. */
  current: CoreInterface;
}

/** The topbar's app switcher, filled by the launcher (Account, Admin, enrolled apps). */
export function CoreAppSwitcher({ current }: CoreAppSwitcherProps) {
  const launcher = useLauncher();
  const apps: AppSwitcherEntry[] = (launcher.data?.entries ?? []).map((entry) => ({
    id: entry.id,
    name: entry.name,
    href: entry.url,
    icon: <EntryIcon entry={entry} />,
    current: entry.kind === current,
    more: entry.more,
  }));

  return <AppSwitcher apps={apps} />;
}
