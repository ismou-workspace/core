import type { EnrolledApp } from '@ismou-workspace/core-contracts';
import {
  Button,
  CheckboxField,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
} from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../../translations';
import { useRevokeApp } from './use-enrolled-apps';

export interface RevokeAppDialogProps {
  app: EnrolledApp;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Revokes an app: its data stays in it; its files on the platform go only when asked. */
export function RevokeAppDialog({ app, open, onOpenChange }: RevokeAppDialogProps) {
  const messages = useMessages();
  const t = messages.admin.apps.revocation;
  const revoke = useRevokeApp();
  const [deleteFiles, setDeleteFiles] = useState(false);

  function handleOpenChange(nextOpen: boolean) {
    revoke.reset();
    setDeleteFiles(false);
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.title(app.name)}</DialogTitle>
          <DialogDescription>{t.description(app.name)}</DialogDescription>
        </DialogHeader>
        <CheckboxField
          id={`revoke-${app.id}-files`}
          label={t.deleteFiles}
          description={t.deleteFilesDescription(app.name)}
          checked={deleteFiles}
          onCheckedChange={(checked) => setDeleteFiles(checked === true)}
        />
        <ErrorAlert title={t.failed} error={revoke.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{messages.common.cancel}</Button>
          </DialogClose>
          <Button
            variant="destructive"
            loading={revoke.isPending}
            onClick={() =>
              revoke.mutate(
                { appId: app.id, deleteFiles },
                { onSuccess: () => handleOpenChange(false) },
              )
            }
          >
            {t.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
