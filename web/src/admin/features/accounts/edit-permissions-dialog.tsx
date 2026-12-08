import { type AdminPermission, isAdminPermission } from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import {
  Button,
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
import { PermissionChecklist } from '../permissions/permission-checklist';
import { useUpdatePermissions } from './use-accounts';

interface PermissionsFormProps {
  target: AccountWithPermissions;
  onSaved: () => void;
}

function PermissionsForm({ target, onSaved }: PermissionsFormProps) {
  const [permissions, setPermissions] = useState<AdminPermission[]>(
    target.permissions.filter(isAdminPermission),
  );
  const messages = useMessages();
  const t = messages.admin.accounts.rights;
  const update = useUpdatePermissions();

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t.title(target.account.name)}</DialogTitle>
        <DialogDescription>{t.description}</DialogDescription>
      </DialogHeader>
      <PermissionChecklist
        value={permissions}
        onChange={setPermissions}
        disabled={update.isPending}
      />
      <ErrorAlert title={t.failed} error={update.error} />
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline">{messages.common.cancel}</Button>
        </DialogClose>
        <Button
          loading={update.isPending}
          onClick={() =>
            update.mutate({ accountId: target.account.id, permissions }, { onSuccess: onSaved })
          }
        >
          {messages.common.save}
        </Button>
      </DialogFooter>
    </>
  );
}

export interface EditPermissionsDialogProps {
  /** The account whose permissions are edited. */
  target: AccountWithPermissions;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The form is remounted on every opening, so it always starts from `target`'s permissions. */
export function EditPermissionsDialog({ target, open, onOpenChange }: EditPermissionsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <PermissionsForm target={target} onSaved={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
