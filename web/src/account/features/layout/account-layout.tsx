import { AccountAppIcon } from '@ismou-workspace/ui';
import { KeyIcon, PaletteIcon, TrashIcon, UserIcon } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { CoreFrame } from '../../../shared/frame/core-frame';
import type { CoreNavigationItem } from '../../../shared/frame/core-navigation';
import { useMessages } from '../../../translations';

/** The Account interface: the signed-in account managing itself, orange, a key for its mark. */
export function AccountLayout() {
  const messages = useMessages();
  const t = messages.account.navigation;
  const navigation = useMemo<readonly CoreNavigationItem[]>(
    () => [
      { to: CORE_WEB_PATHS.profile, label: t.profile, icon: UserIcon },
      { to: CORE_WEB_PATHS.appearance, label: t.appearance, icon: PaletteIcon },
      { to: CORE_WEB_PATHS.security, label: t.security, icon: KeyIcon },
      { to: CORE_WEB_PATHS.accountDeletion, label: t.deletion, icon: TrashIcon },
    ],
    [t],
  );
  return (
    <CoreFrame
      interface="account"
      appIcon={<AccountAppIcon />}
      appName={messages.account.name}
      primary="blue"
      home={CORE_WEB_PATHS.profile}
      navigation={navigation}
    />
  );
}
