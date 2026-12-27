import type { LauncherEntry } from '@ismou-workspace/contracts';
import {
  AccountAppIcon,
  AdminAppIcon,
  type AppSwitcherEntry,
  ArtemisAppIcon,
} from '@ismou-workspace/ui';
import type { CoreInterface } from './core-frame';
import { useLauncher } from './use-launcher';

/** The core's own interfaces get their painted mark; apps get the icon they serve. */
function EntryIcon({ entry }: { entry: LauncherEntry }) {
  if (entry.id === 'artemis') return <ArtemisAppIcon size="lg" />;
  if (entry.kind === 'account') return <AccountAppIcon size="lg" />;
  if (entry.kind === 'admin') return <AdminAppIcon size="lg" />;
  return <img src={entry.iconUrl} alt="" className="size-12" />;
}

/**
 * What the app switcher lists, filled by the launcher (Artemis, Account, Admin, enrolled apps), the
 * interface being used (`current`) marked. The frame opens it from the interface's name.
 */
export function useAppSwitcherEntries(current: CoreInterface): AppSwitcherEntry[] {
  const launcher = useLauncher();
  return (launcher.data?.entries ?? []).map((entry) => ({
    id: entry.id,
    name: entry.name,
    href: entry.url,
    icon: <EntryIcon entry={entry} />,
    current: entry.id === current,
    more: entry.more,
  }));
}
