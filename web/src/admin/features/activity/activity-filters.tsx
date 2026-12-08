import {
  ACTIVITY_ACTIONS,
  type ActivityLevel,
  activityNamespace,
} from '@ismou-workspace/contracts';
import { ACTIVITY_CORE_APP_ID } from '@ismou-workspace/core-contracts';
import {
  Button,
  CoreAppIcon,
  DateRangeField,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  EntityAvatar,
  Identity,
  Inline,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchableOptions,
  SelectButton,
  type SelectOption,
  SelectOptions,
  SelectValue,
} from '@ismou-workspace/ui';
import { useTranslator } from '@ismou-workspace/web-kit';
import { XIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { accountAvatarProps } from '../../../shared/avatar/account-avatar';
import { useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { useAccounts } from '../accounts/use-accounts';
import { EnrolledAppIcon } from '../apps/enrolled-app-icon';
import { useEnrolledApps } from '../apps/use-enrolled-apps';
import { matchesSearch } from '../search/matches-search';
import type { ActivityFilterName, ActivityFilters } from './use-activity-filters';

interface FilterMenuProps {
  label: string;
  /** The menu's accessible name, e.g. "Filter by level". */
  filterLabel: string;
  allLabel: string;
  value: string | undefined;
  options: readonly SelectOption[];
  onChange: (value: string | undefined) => void;
}

const ALL = '';

function FilterMenu({ label, filterLabel, allLabel, value, options, onChange }: FilterMenuProps) {
  const selected = options.find((option) => option.value === value);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SelectButton label={label} active={value !== undefined} aria-label={filterLabel}>
          <SelectValue option={selected ?? { label: value ?? '' }} />
        </SelectButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-96 min-w-56">
        <SelectOptions
          value={value ?? ALL}
          options={options}
          emptyOption={{ value: ALL, label: allLabel }}
          onValueChange={(next) => onChange(next === ALL ? undefined : next)}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ActionFilter({ value, onChange }: Pick<FilterMenuProps, 'value' | 'onChange'>) {
  const translator = useTranslator();
  const t = useMessages().admin.logs.filters.action;
  const groups: Partial<Record<string, string>> = t.groups;
  const namespaceLabel = (namespace: string) =>
    groups[namespace] ?? namespace.charAt(0).toUpperCase() + namespace.slice(1);
  const options: SelectOption[] = ACTIVITY_ACTIONS.map((action) => ({
    value: action,
    label: translator.activityActionLabel(action),
    group: namespaceLabel(activityNamespace(action)),
  }));
  // An action reported by an app but unknown here can still be filtered on (from a URL).
  if (value && !options.some((option) => option.value === value)) {
    options.push({ value, label: value, group: t.other });
  }
  return (
    <FilterMenu
      label={t.label}
      filterLabel={t.filterBy}
      allLabel={t.all}
      value={value}
      options={options}
      onChange={onChange}
    />
  );
}

function AppFilter({ value, onChange }: Pick<FilterMenuProps, 'value' | 'onChange'>) {
  const t = useMessages().admin.logs;
  const canReadApps = useHasPermission('admin:apps:read');
  const apps = useEnrolledApps({ enabled: canReadApps });
  const options: SelectOption[] = [
    {
      value: ACTIVITY_CORE_APP_ID,
      label: t.coreApp,
      icon: <CoreAppIcon size="xs" />,
    },
    ...(apps.data?.apps ?? []).map((app) => ({
      value: app.id,
      label: app.name,
      icon: <EnrolledAppIcon appUrl={app.url} name={app.name} size="xs" />,
    })),
  ];
  return (
    <FilterMenu
      label={t.filters.app.label}
      filterLabel={t.filters.app.filterBy}
      allLabel={t.filters.app.all}
      value={value}
      options={options}
      onChange={onChange}
    />
  );
}

/** Accounts are many: a searchable list rather than a menu. */
function AccountFilter({ value, onChange }: Pick<FilterMenuProps, 'value' | 'onChange'>) {
  const translator = useTranslator();
  const t = useMessages().admin.logs.filters.account;
  const canReadAccounts = useHasPermission('admin:accounts:read');
  const accounts = useAccounts({ enabled: canReadAccounts });
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const all = (accounts.data?.accounts ?? []).map(({ account }) => account);
  const selected = all.find((account) => account.id === value);
  const shown = all.filter((account) => matchesSearch(search, [account.name, account.email]));
  const label = translator.entity('account');

  const choose = (accountId: string | undefined) => {
    onChange(accountId);
    setOpen(false);
    setSearch('');
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <SelectButton label={label} active={value !== undefined} aria-label={t.filterBy}>
          <SelectValue
            option={
              selected
                ? {
                    label: selected.name,
                    icon: <EntityAvatar {...accountAvatarProps(selected)} size={16} />,
                  }
                : { label: value?.slice(0, 8) ?? '' }
            }
          />
        </SelectButton>
      </PopoverTrigger>
      <PopoverContent className="p-0">
        <SearchableOptions
          search={search}
          onSearchChange={setSearch}
          searchLabel={t.search}
          placeholder={t.placeholder}
          value={value}
          onSelect={(next) => choose(next === ALL ? undefined : next)}
          emptyOption={value === undefined ? undefined : { value: ALL, label: t.all }}
          notice={
            canReadAccounts
              ? undefined
              : t.restricted(translator.permissionLabel('admin:accounts:read'))
          }
          options={
            accounts.isPending
              ? []
              : shown.map((account) => ({
                  value: account.id,
                  content: (
                    <Identity
                      size="sm"
                      media={<EntityAvatar {...accountAvatarProps(account)} size={20} />}
                      title={account.name}
                      description={account.email}
                    />
                  ),
                }))
          }
        />
      </PopoverContent>
    </Popover>
  );
}

export interface ActivityFiltersBarProps {
  filters: ActivityFilters;
  onChange: (name: ActivityFilterName, value: string | undefined) => void;
  onClear: () => void;
  isFiltered: boolean;
}

/** The toolbar above the log: account, app, level, action and period. */
export function ActivityFiltersBar({
  filters,
  onChange,
  onClear,
  isFiltered,
}: ActivityFiltersBarProps) {
  const t = useMessages().admin.logs.filters;
  const levelOptions: SelectOption[] = [
    { value: 'warn' satisfies ActivityLevel, label: t.level.warn },
    { value: 'error' satisfies ActivityLevel, label: t.level.error },
  ];

  return (
    <Inline wrap role="toolbar" aria-label={t.label}>
      <AccountFilter value={filters.accountId} onChange={(value) => onChange('accountId', value)} />
      <AppFilter value={filters.appId} onChange={(value) => onChange('appId', value)} />
      <FilterMenu
        label={t.level.label}
        filterLabel={t.level.filterBy}
        allLabel={t.level.all}
        value={filters.level}
        options={levelOptions}
        onChange={(value) => onChange('level', value)}
      />
      <ActionFilter value={filters.action} onChange={(value) => onChange('action', value)} />
      <DateRangeField
        from={filters.from}
        to={filters.to}
        onFromChange={(value) => onChange('from', value)}
        onToChange={(value) => onChange('to', value)}
      />
      {isFiltered && (
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onClear}>
          <XIcon />
          {t.clear}
        </Button>
      )}
    </Inline>
  );
}
