import type { Invitation } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Badge,
  type BadgeProps,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  ErrorAlert,
  IconMark,
  Identity,
  RowAction,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  RowListSkeleton,
  Text,
} from '@ismou-workspace/ui';
import { EnvelopeSimpleIcon, LinkSimpleIcon, ProhibitIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { useMessages } from '../../../translations';
import { useInvitations, useRevokeInvitation } from './use-sign-up';

const STATE_BADGES: Record<Invitation['state'], BadgeProps['variant']> = {
  pending: 'info',
  used: 'success',
  expired: 'subtle',
};

interface RevokeInvitationDialogProps {
  invitation: Invitation;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Revokes an invitation: its link stops working. */
function RevokeInvitationDialog({ invitation, open, onOpenChange }: RevokeInvitationDialogProps) {
  const messages = useMessages();
  const t = messages.admin.settings.invitations.revocation;
  const revoke = useRevokeInvitation();

  function handleOpenChange(nextOpen: boolean) {
    revoke.reset();
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>
            {invitation.email ? t.descriptionFor(invitation.email) : t.description}
          </DialogDescription>
        </DialogHeader>
        <ErrorAlert title={t.failed} error={revoke.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{messages.common.cancel}</Button>
          </DialogClose>
          <Button
            variant="destructive"
            loading={revoke.isPending}
            onClick={() =>
              revoke.mutate(invitation.id, { onSuccess: () => handleOpenChange(false) })
            }
          >
            {t.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface InvitationRowProps {
  invitation: Invitation;
  canRevoke: boolean;
  formatDate: (iso: string) => string;
}

function InvitationRow({ invitation, canRevoke, formatDate }: InvitationRowProps) {
  const t = useMessages().admin.settings.invitations;
  const [revoking, setRevoking] = useState(false);
  const revocable = canRevoke && invitation.state === 'pending';
  const title = invitation.email ?? t.anyone;
  const actions: EntityMenuAction[] = revocable
    ? [
        {
          id: 'revoke',
          label: t.revoke,
          icon: <ProhibitIcon />,
          destructive: true,
          onSelect: () => setRevoking(true),
        },
      ]
    : [];
  const status =
    invitation.state === 'used' && invitation.usedAt
      ? t.usedBy(invitation.usedBy?.name ?? t.deletedAccount, formatDate(invitation.usedAt))
      : invitation.state === 'expired'
        ? t.expired(formatDate(invitation.expiresAt))
        : t.expires(formatDate(invitation.expiresAt));

  return (
    <EntityMenu label={t.actionsFor(title)} actions={actions}>
      <RowListItem>
        <RowColumns>
          <RowCell size="identity">
            <Identity
              media={
                <IconMark>
                  {invitation.email ? <EnvelopeSimpleIcon /> : <LinkSimpleIcon />}
                </IconMark>
              }
              title={title}
              badge={
                <Badge variant={STATE_BADGES[invitation.state]}>{t.states[invitation.state]}</Badge>
              }
              description={status}
            />
          </RowCell>
          <RowCell>
            <Text muted className="line-clamp-1">
              {t.createdBy(
                invitation.createdBy?.name ?? t.deletedAccount,
                formatDate(invitation.createdAt),
              )}
            </Text>
          </RowCell>
        </RowColumns>
        {revocable && (
          <RowAction>
            <EntityMenuButton />
          </RowAction>
        )}
        {revocable && (
          <RevokeInvitationDialog
            invitation={invitation}
            open={revoking}
            onOpenChange={setRevoking}
          />
        )}
      </RowListItem>
    </EntityMenu>
  );
}

/** The invitations, newest first: pending ones can be revoked; used and expired ones stay a month. */
export function InvitationList({ canRevoke }: { canRevoke: boolean }) {
  const t = useMessages().admin.settings.invitations;
  const locale = useLocale();
  const format = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
    [locale],
  );
  const invitations = useInvitations();

  if (invitations.isPending) return <RowListSkeleton label={t.loading} rows={2} />;
  if (invitations.isError) return <ErrorAlert title={t.loadFailed} error={invitations.error} />;
  if (invitations.data.invitations.length === 0) return <Text muted>{t.empty}</Text>;

  return (
    <RowList>
      {invitations.data.invitations.map((invitation) => (
        <InvitationRow
          key={invitation.id}
          invitation={invitation}
          canRevoke={canRevoke}
          formatDate={(iso) => format.format(new Date(iso))}
        />
      ))}
    </RowList>
  );
}
