import { ACCEPTED_IMAGE_TYPES, MAX_IMAGE_UPLOAD_BYTES } from '@ismou-workspace/contracts';
import { type AccountUpdate, AccountUpdateSchema } from '@ismou-workspace/core-contracts';
import { AvatarPickerDialog, EditableAvatar, EntityAvatar, InlineField } from '@ismou-workspace/ui';
import { useState } from 'react';
import { accountAvatarProps } from '../../../shared/avatar/account-avatar';
import { useCurrentAccount } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { useChangeAvatar } from './use-change-avatar';
import { useUpdateProfile } from './use-update-profile';

type ProfileField = keyof AccountUpdate;

/** Who the signed-in account is: its picture (opens the picker) and each value, editable in place. */
export function ProfileDetails() {
  const t = useMessages();
  const { account } = useCurrentAccount();
  const update = useUpdateProfile();
  const changeAvatar = useChangeAvatar();
  const [picking, setPicking] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<ProfileField, string>>>({});

  const setError = (field: ProfileField, message: string | undefined) =>
    setErrors((current) => ({ ...current, [field]: message }));

  /** Rejects to keep the field open with the draft (see `InlineField`). */
  async function commit(field: ProfileField, value: string) {
    if (!AccountUpdateSchema.safeParse({ [field]: value }).success) {
      const message = t.fields.errors[field];
      setError(field, message);
      throw new Error(message);
    }
    try {
      await update.mutateAsync({ [field]: value });
      setError(field, undefined);
    } catch (error) {
      setError(field, error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-10 sm:flex-row sm:items-center sm:gap-10">
      <EditableAvatar label={t.account.profile.changePicture} onClick={() => setPicking(true)}>
        <EntityAvatar {...accountAvatarProps(account)} size={112} />
      </EditableAvatar>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <InlineField
          label={t.fields.name}
          value={account.name}
          autoComplete="name"
          error={errors.name}
          onCommit={(value) => commit('name', value)}
          onCancel={() => setError('name', undefined)}
        />
        <InlineField
          label={t.fields.email}
          type="email"
          value={account.email}
          autoComplete="email"
          error={errors.email}
          onCommit={(value) => commit('email', value)}
          onCancel={() => setError('email', undefined)}
        />
      </div>

      <AvatarPickerDialog
        open={picking}
        onOpenChange={setPicking}
        acceptedTypes={ACCEPTED_IMAGE_TYPES}
        maxBytes={MAX_IMAGE_UPLOAD_BYTES}
        onSave={(choice) => changeAvatar.mutateAsync(choice)}
      />
    </div>
  );
}
