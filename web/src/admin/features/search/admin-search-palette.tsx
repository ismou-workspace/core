import { isAdminPermission } from '@ismou-workspace/contracts';
import {
  Badge,
  EntityAvatar,
  SearchPalette,
  type SearchPaletteFilter,
  type SearchPaletteGroup,
} from '@ismou-workspace/ui';
import { useTranslator } from '@ismou-workspace/web-kit';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { appAddress } from '../../../shared/apps/app-address';
import { accountAvatarProps } from '../../../shared/avatar/account-avatar';
import { useCurrentAccount, useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { SEARCH_KINDS, type SearchKind } from '../../api/search.api';
import { EnrolledAppIcon } from '../apps/enrolled-app-icon';
import { appDetailsPath } from '../apps/use-app-details';
import { useAdminSearch } from './use-admin-search';
import { listSearchPath } from './use-list-search';

/** The list page of each kind, where "See all results" opens it filtered. */
const LIST_PATHS: Record<SearchKind, string> = {
  app: CORE_WEB_PATHS.apps,
  account: CORE_WEB_PATHS.accounts,
};

function isSearchKind(value: string | undefined): value is SearchKind {
  return SEARCH_KINDS.some((kind) => kind === value);
}

/**
 * The search across Admin, in the sidebar (⌘K / Ctrl K): the enrolled apps first, then the
 * accounts; with no query, every app and the accounts created last. An app opens its details on
 * the Applications page, an account the Users page filtered to it. Only for accounts reading the
 * apps or the accounts.
 */
export function AdminSearchPalette() {
  const canReadApps = useHasPermission('admin:apps:read');
  const canReadAccounts = useHasPermission('admin:accounts:read');
  if (!canReadApps && !canReadAccounts) return null;
  return <Palette />;
}

function Palette() {
  const messages = useMessages();
  const t = messages.admin.search;
  const translator = useTranslator();
  const navigate = useNavigate();
  const current = useCurrentAccount();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<SearchKind>();
  const search = useAdminSearch(query, kind, open);
  const recent = search.answered === '';

  const groups: SearchPaletteGroup[] = search.groups.map((group) =>
    group.kind === 'app'
      ? {
          id: 'app',
          label: translator.entity('app', 2),
          items: group.items.map((app) => ({
            id: app.id,
            title: app.name,
            media: <EnrolledAppIcon appUrl={app.url} name={app.name} />,
            badge: app.updatePending && (
              <Badge variant="warning">{messages.admin.apps.update.pending}</Badge>
            ),
            details: [
              appAddress(app.url),
              ...(app.version ? [messages.admin.marketplace.version(app.version)] : []),
              ...(app.listed ? [] : [messages.admin.capabilities.unlisted]),
            ],
            onSelect: () => navigate(appDetailsPath(app.id)),
          })),
        }
      : {
          id: 'account',
          label: recent ? t.recentAccounts : translator.entity('account', 2),
          items: group.items.map(({ account, permissions }) => ({
            id: account.id,
            title: account.name,
            media: <EntityAvatar {...accountAvatarProps(account)} size={36} />,
            badge: account.id === current.account.id && (
              <Badge variant="subtle">{messages.common.you}</Badge>
            ),
            details: [
              account.email,
              ...(permissions.some(isAdminPermission) ? [t.administrator] : []),
            ],
            onSelect: () => navigate(listSearchPath(CORE_WEB_PATHS.accounts, account.email)),
          })),
        },
  );

  const filters: SearchPaletteFilter[] = SEARCH_KINDS.filter((candidate) =>
    search.totals.has(candidate),
  ).map((candidate) => ({
    id: candidate,
    label: translator.entity(candidate, 2),
    count: search.totals.get(candidate),
  }));

  return (
    <SearchPalette
      query={query}
      onQueryChange={setQuery}
      placeholder={t.placeholder}
      groups={groups}
      filters={filters}
      filter={kind}
      onFilterChange={(next) => setKind(isSearchKind(next) ? next : undefined)}
      loading={search.loading}
      failed={search.failed}
      // Narrowed to one kind, its list page shows every result, filtered by the query.
      onSeeAll={kind && ((searched) => navigate(listSearchPath(LIST_PATHS[kind], searched)))}
      onOpenChange={setOpen}
    />
  );
}
