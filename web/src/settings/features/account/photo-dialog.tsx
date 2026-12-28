import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Dialog, Notice, PhotoPicker } from '@ismou-workspace/ui';
import { ApiError } from '@ismou-workspace/web-kit';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCurrentAccount } from '../../../shared/session/use-current-account';
import { setCurrentAccount } from '../../../shared/session/use-current-session';
import { useMessages } from '../../../translations';
import { drawFace, uploadPhoto } from './account.api';

/** The refusals of a file itself, not of the moment. */
const BAD_FILE = new Set([400, 413, 415, 422]);

export function PhotoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useMessages();
  const shared = useSharedMessages().common;
  const queryClient = useQueryClient();
  const { account } = useCurrentAccount();
  const change = useMutation({
    mutationFn: (make: () => Promise<AccountWithPermissions>) => make(),
    onSuccess: (current) => setCurrentAccount(queryClient, current),
  });
  const close = () => {
    change.reset();
    onClose();
  };
  const { avatar } = account;
  const badFile = change.error instanceof ApiError && BAD_FILE.has(change.error.status);
  return (
    <Dialog
      open={open}
      onClose={close}
      wide
      title={t.account.photoTitle}
      actions={
        <Button variant="ink" onClick={close}>
          {shared.close}
        </Button>
      }
    >
      <PhotoPicker
        name={account.name}
        {...(avatar.kind === 'file' ? { photo: avatar.url } : { seed: avatar.seed })}
        onUpload={(file) => change.mutate(() => uploadPhoto(file))}
        onFace={() => change.mutate(() => drawFace(crypto.randomUUID()))}
        // Without a photo there is the face drawn for the account.
        onRemove={() => change.mutate(() => drawFace(account.id))}
      />
      {change.error && (
        <Notice tone="warning" title={badFile ? t.account.badPhoto : t.renderer.failed} />
      )}
    </Dialog>
  );
}
