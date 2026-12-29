import { type AccountUpdate, AccountUpdateSchema } from '@ismou-workspace/core-contracts';
import { Avatar, EditInPlace } from '@ismou-workspace/ui';
import { ApiError } from '@ismou-workspace/web-kit';
import { CameraIcon } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCurrentAccount } from '../../../shared/session/use-current-account';
import { setCurrentAccount } from '../../../shared/session/use-current-session';
import { useMessages } from '../../../translations';
import { updateAccount } from './account.api';
import { PhotoDialog } from './photo-dialog';

/** Who is signed in: the photo (a click changes it), the name and the email (edited where they are). */
export function ProfileHead() {
  const t = useMessages().account;
  const queryClient = useQueryClient();
  const { account } = useCurrentAccount();
  const [changing, setChanging] = useState(false);
  const { avatar } = account;

  /** Keeps one of them: a refusal is said under the field, in the words of the page. */
  async function keep(update: AccountUpdate) {
    if (!AccountUpdateSchema.safeParse(update).success) {
      throw new Error('name' in update ? t.enterName : t.enterEmail);
    }
    try {
      setCurrentAccount(queryClient, await updateAccount(update));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) throw new Error(t.emailTaken);
      throw error;
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-5">
      <button
        type="button"
        aria-label={t.changePhoto}
        onClick={() => setChanging(true)}
        className="group relative shrink-0 rounded-full"
      >
        <Avatar
          name={account.name}
          {...(avatar.kind === 'file' ? { photo: avatar.url } : { seed: avatar.seed })}
          size={96}
        />
        <span className="absolute inset-0 grid place-items-center rounded-full bg-backdrop text-white opacity-0 transition-opacity duration-quick group-hover:opacity-100 group-focus-visible:opacity-100">
          <CameraIcon aria-hidden className="size-6" />
        </span>
      </button>
      <div className="grid min-w-0 flex-1 justify-items-start">
        <EditInPlace
          value={account.name}
          label={t.name}
          help={t.nameHint}
          className="text-title"
          onKeep={(name) => keep({ name })}
        />
        <EditInPlace
          value={account.email}
          label={t.email}
          help={t.emailHint}
          onKeep={(email) => keep({ email })}
        />
      </div>
      <PhotoDialog open={changing} onClose={() => setChanging(false)} />
    </div>
  );
}
