import type { EnrolledNativeClient } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  AppLogo,
  Badge,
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
  Identity,
  Inline,
  RowAction,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  RowListSkeleton,
  Text,
} from '@ismou-workspace/ui';
import { PlugsIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { useMessages } from '../../../translations';
import { useNativeClients, useRevokeNativeClient } from './use-native-clients';

interface RevokeNativeClientDialogProps {
  client: EnrolledNativeClient;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Revokes a native client: every device signed in with it signs out. */
function RevokeNativeClientDialog({ client, open, onOpenChange }: RevokeNativeClientDialogProps) {
  const messages = useMessages();
  const t = messages.admin.nativeClients.revocation;
  const revoke = useRevokeNativeClient();

  function handleOpenChange(nextOpen: boolean) {
    revoke.reset();
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.title(client.name)}</DialogTitle>
          <DialogDescription>{t.description(client.name)}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={t.failed} error={revoke.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{messages.common.cancel}</Button>
          </DialogClose>
          <Button
            variant="destructive"
            loading={revoke.isPending}
            onClick={() => revoke.mutate(client.id, { onSuccess: () => handleOpenChange(false) })}
          >
            {t.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface NativeClientRowProps {
  client: EnrolledNativeClient;
  canRevoke: boolean;
  enrolledOn: Intl.DateTimeFormat;
}

function NativeClientRow({ client, canRevoke, enrolledOn }: NativeClientRowProps) {
  const messages = useMessages();
  const t = messages.admin.nativeClients;
  const [revoking, setRevoking] = useState(false);
  const revocable = canRevoke && !client.builtIn;
  const actions: EntityMenuAction[] = revocable
    ? [
        {
          id: 'revoke',
          label: messages.admin.apps.revoke,
          icon: <PlugsIcon />,
          destructive: true,
          onSelect: () => setRevoking(true),
        },
      ]
    : [];

  return (
    <EntityMenu label={messages.admin.apps.actionsFor(client.name)} actions={actions}>
      <RowListItem>
        <RowColumns>
          <RowCell size="identity">
            <Identity
              media={<AppLogo name={client.name} />}
              title={client.name}
              description={t.enrolled(enrolledOn.format(new Date(client.enrolledAt)))}
            />
          </RowCell>
          <RowCell>
            {client.description && (
              <Text muted className="line-clamp-1">
                {client.description}
              </Text>
            )}
            <Inline gap="xs">
              {client.builtIn && <Badge variant="subtle">{t.builtIn}</Badge>}
              <Badge variant="subtle">{t.permissionCount(client.permissions.length)}</Badge>
            </Inline>
          </RowCell>
        </RowColumns>
        {revocable && (
          <RowAction>
            <EntityMenuButton />
          </RowAction>
        )}
        {revocable && (
          <RevokeNativeClientDialog client={client} open={revoking} onOpenChange={setRevoking} />
        )}
      </RowListItem>
    </EntityMenu>
  );
}

/** The enrolled native clients (apps installed on devices). Nothing shows while there is none. */
export function NativeClientList({ canRevoke }: { canRevoke: boolean }) {
  const t = useMessages().admin.nativeClients;
  const locale = useLocale();
  const enrolledOn = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }),
    [locale],
  );
  const clients = useNativeClients();

  if (clients.isPending) return <RowListSkeleton label={t.loading} rows={1} media="square" />;
  if (clients.isError) return <ErrorAlert title={t.failed} error={clients.error} />;
  if (clients.data.clients.length === 0) return <Text muted>{t.empty}</Text>;

  return (
    <RowList>
      {clients.data.clients.map((client) => (
        <NativeClientRow
          key={client.id}
          client={client}
          canRevoke={canRevoke}
          enrolledOn={enrolledOn}
        />
      ))}
    </RowList>
  );
}
