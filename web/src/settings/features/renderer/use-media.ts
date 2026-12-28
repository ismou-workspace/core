import { useDirectoryAccounts } from '@ismou-workspace/app-react';
import type { SettingsMedia } from '@ismou-workspace/contracts';
import type { MediaProps } from '@ismou-workspace/ui';

/** The design system's media for these, the accounts among them looked up. */
export function useMedia(media: readonly (SettingsMedia | undefined)[]) {
  const accounts = useDirectoryAccounts(
    media.flatMap((one) => (one && 'account' in one ? [one.account] : [])),
  );
  return (one: SettingsMedia | undefined): MediaProps | undefined => {
    if (!one) return undefined;
    if ('icon' in one) return { icon: one.icon };
    if ('image' in one) return { image: one.image };
    const account = accounts.get(one.account);
    return {
      person: {
        name: account?.name ?? '',
        seed: one.account,
        ...(account?.avatar.kind === 'file' && { photo: account.avatar.url }),
      },
    };
  };
}
