import type { Account } from '@ismou-workspace/contracts';

export interface AccountAvatarProps {
  /** Seed of the generated face. */
  name: string;
  /** The uploaded picture, shown instead of the face. */
  imageUrl?: string;
}

/** What `EntityAvatar` (and `AccountMenu`) need to draw an account's avatar. */
export function accountAvatarProps({ id, avatar }: Account): AccountAvatarProps {
  return avatar.kind === 'generated' ? { name: avatar.seed } : { name: id, imageUrl: avatar.url };
}
