import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import {
  Badge,
  Button,
  EntityAvatar,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  ErrorAlert,
  Identity,
  RowAction,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  RowListSkeleton,
  SectionLabel,
  Stack,
} from '@ismou-workspace/ui';
import { useTranslator } from '@ismou-workspace/web-kit';
import { CopyIcon, SlidersHorizontalIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { accountAvatarProps } from '../../../shared/avatar/account-avatar';
import { useCurrentAccount, useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { AccountRightsBadges } from '../permissions/account-rights-badges';
import { matchesSearch } from '../search/matches-search';
import { NoSearchResults } from '../search/no-search-results';
import { useListSearch } from '../search/use-list-search';
import { EditPermissionsDialog } from './edit-permissions-dialog';
import { useAccounts } from './use-accounts';

interface AccountRowProps {
  accountWithPermissions: AccountWithPermissions;
  isCurrent: boolean;
  canEdit: boolean;
}

function AccountRow({ accountWithPermissions, isCurrent, canEdit }: AccountRowProps) {
  const messages = useMessages();
  const t = messages.admin.accounts;
  const [editing, setEditing] = useState(false);
  const { account, permissions } = accountWithPermissions;
  // Nobody edits their own permissions (the core refuses it too).
  const canEditThis = canEdit && !isCurrent;
  const actions: EntityMenuAction[] = [
    ...(canEditThis
      ? [
          {
            id: 'edit-permissions',
            label: t.editPermissions,
            icon: <SlidersHorizontalIcon />,
            onSelect: () => setEditing(true),
          },
        ]
      : []),
    {
      id: 'copy-email',
      label: t.copyEmail,
      icon: <CopyIcon />,
      onSelect: () => void navigator.clipboard.writeText(account.email),
    },
  ];

  return (
    <EntityMenu label={t.actionsFor(account.name)} actions={actions}>
      <RowListItem>
        <RowColumns>
          <RowCell size="identity">
            <Identity
              media={<EntityAvatar {...accountAvatarProps(account)} size={40} />}
              title={account.name}
              badge={isCurrent && <Badge variant="subtle">{messages.common.you}</Badge>}
              description={account.email}
            />
          </RowCell>
          <RowCell>
            <AccountRightsBadges permissions={permissions} />
          </RowCell>
        </RowColumns>
        <RowAction>
          {canEditThis && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={t.editPermissionsOf(account.name)}
              onClick={() => setEditing(true)}
            >
              <SlidersHorizontalIcon />
              {t.editPermissions}
            </Button>
          )}
          <EntityMenuButton />
        </RowAction>
        {canEditThis && (
          <EditPermissionsDialog
            target={accountWithPermissions}
            open={editing}
            onOpenChange={setEditing}
          />
        )}
      </RowListItem>
    </EntityMenu>
  );
}

/** Every account of the platform with its permissions, filtered by the page's search. */
export function AccountList() {
  const translator = useTranslator();
  const t = useMessages().admin.accounts;
  const accounts = useAccounts();
  const current = useCurrentAccount();
  const canEdit = useHasPermission('admin:accounts:write');
  const { query } = useListSearch();

  if (accounts.isPending) return <RowListSkeleton label={t.loading} badges={3} />;

  if (accounts.isError) return <ErrorAlert title={t.failed} error={accounts.error} />;

  const all = accounts.data.accounts;
  const shown = all.filter(({ account }) => matchesSearch(query, [account.name, account.email]));
  if (shown.length === 0) return <NoSearchResults title={t.noMatch} />;

  return (
    <Stack asChild gap="sm">
      <section aria-label={translator.entity('account', 2)}>
        <SectionLabel>{t.count(shown.length, all.length)}</SectionLabel>
        <RowList>
          {shown.map((accountWithPermissions) => (
            <AccountRow
              key={accountWithPermissions.account.id}
              accountWithPermissions={accountWithPermissions}
              isCurrent={accountWithPermissions.account.id === current.account.id}
              canEdit={canEdit}
            />
          ))}
        </RowList>
      </section>
    </Stack>
  );
}
