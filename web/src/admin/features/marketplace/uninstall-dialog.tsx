import type { Installation } from '@ismou-workspace/core-contracts';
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
import { useUninstallApp } from './use-marketplace';

export interface UninstallDialogProps {
  installation: Installation;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Uninstalls an app: it is revoked, its containers go, and its data too only when asked. */
export function UninstallDialog({ installation, open, onOpenChange }: UninstallDialogProps) {
  const messages = useMessages();
  const t = messages.admin.marketplace.uninstall;
  const uninstall = useUninstallApp();
  const [deleteData, setDeleteData] = useState(false);

  function handleOpenChange(nextOpen: boolean) {
    uninstall.reset();
    setDeleteData(false);
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.title(installation.name)}</DialogTitle>
          <DialogDescription>{t.description(installation.name)}</DialogDescription>
        </DialogHeader>
        <CheckboxField
          id={`uninstall-${installation.appId}-data`}
          label={t.deleteData}
          description={t.deleteDataDescription(installation.name)}
          checked={deleteData}
          onCheckedChange={(checked) => setDeleteData(checked === true)}
        />
        <ErrorAlert title={t.failed} error={uninstall.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{messages.common.cancel}</Button>
          </DialogClose>
          <Button
            variant="destructive"
            loading={uninstall.isPending}
            onClick={() =>
              uninstall.mutate(
                { appId: installation.appId, deleteData },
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
