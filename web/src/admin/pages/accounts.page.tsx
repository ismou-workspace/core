import { PageHeader, Stack } from '@ismou-workspace/ui';
import { useTranslator } from '@ismou-workspace/web-kit';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { AccountList } from '../features/accounts/account-list';
import { RestrictedNotice } from '../features/restricted-notice';
import { ListSearchBox } from '../features/search/list-search-box';

export function AccountsPage() {
  const translator = useTranslator();
  const t = useMessages().admin;
  const canRead = useHasPermission('admin:accounts:read');

  return (
    <Stack gap="xl">
      <PageHeader
        title={translator.entity('account', 2)}
        description={t.accounts.description}
        actions={canRead && <ListSearchBox label={t.search.accounts} />}
      />
      {canRead ? <AccountList /> : <RestrictedNotice description={t.accounts.restricted} />}
    </Stack>
  );
}
