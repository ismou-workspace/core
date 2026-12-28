import { ACTIVITY_ACTIONS, activityNamespace } from '@ismou-workspace/contracts';
import type { ActivityEvent } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, Menu, type MenuItem } from '@ismou-workspace/ui';
import { CaretDownIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../../translations';
import { dayOf, daysAgo, type Filters, parseDay } from './filters';
import { RangeDialog } from './range-dialog';
import { useEventWords } from './words';

const PRESETS = [
  ['today', 0],
  ['last7', 6],
  ['last30', 29],
] as const;

function Pick({ label, items, search }: { label: string; items: MenuItem[]; search?: boolean }) {
  return (
    <Menu
      items={items}
      {...(search && { search })}
      trigger={
        <Button variant="white" size="small">
          {label}
          <CaretDownIcon aria-hidden weight="bold" className="size-3.5" />
        </Button>
      }
    />
  );
}

/** One of each id, the first order kept. */
function unique<Value extends { id: string }>(values: readonly Value[]) {
  return [...new Map(values.map((value) => [value.id, value])).values()];
}

/** The log's filters. People and apps to pick from are those the log speaks of. */
export function FilterBar({
  filters,
  events,
  onChange,
  onClear,
}: {
  filters: Filters;
  events: readonly ActivityEvent[];
  onChange: (next: Filters) => void;
  onClear: () => void;
}) {
  const t = useMessages().activity;
  const words = useEventWords();
  const locale = useLocale();
  const [ranging, setRanging] = useState(false);

  const accounts = unique(events.flatMap(({ account }) => (account ? [account] : [])));
  const apps = unique(events.flatMap(({ app }) => (app ? [app] : []))).filter(
    ({ id }) => id !== 'core',
  );
  const appName = (id: string) =>
    id === 'core' ? t.core : (apps.find((app) => app.id === id)?.name ?? id);

  const choice = (id: string, label: string, checked: boolean, next: Filters): MenuItem => ({
    id,
    label,
    checked,
    onSelect: () => onChange(next),
  });

  const people: MenuItem[] = [
    choice('all', t.everyone, !filters.account, { account: undefined }),
    ...accounts.map(({ id, name }) => choice(id, name, filters.account === id, { account: id })),
  ];
  const places: MenuItem[] = [
    choice('all', t.allApps, !filters.app && !filters.via, { app: undefined, via: undefined }),
    choice('artemis', t.throughArtemis, filters.via === 'artemis', {
      app: undefined,
      via: 'artemis',
    }),
    'line',
    ...[{ id: 'core', name: t.core }, ...apps].map(({ id, name }) =>
      choice(`app-${id}`, name, filters.app === id, { app: id, via: undefined }),
    ),
  ];
  const namespaces = [...new Set(ACTIVITY_ACTIONS.map(activityNamespace))];
  const actions: MenuItem[] = [
    choice('all', t.allActions, !filters.action, { action: undefined }),
    ...namespaces.flatMap((namespace): MenuItem[] => [
      { heading: t.namespaces[namespace as keyof typeof t.namespaces] ?? namespace },
      ...ACTIVITY_ACTIONS.filter((action) => activityNamespace(action) === namespace).map(
        (action) => choice(action, words.action(action), filters.action === action, { action }),
      ),
    ]),
  ];
  const LEVELS = [
    [undefined, t.allLevels],
    ['warn', t.warnings],
    ['error', t.errors],
  ] as const;
  const levels = LEVELS.map(([level, label]) =>
    choice(level ?? 'all', label, filters.level === level, { level }),
  );

  const preset = filters.to
    ? undefined
    : PRESETS.find(([, days]) => filters.from === dayOf(daysAgo(days)));
  const short = (day: string | undefined) => {
    const date = parseDay(day);
    return date && new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date);
  };
  const period =
    !filters.from && !filters.to
      ? t.last90
      : preset
        ? t[preset[0]]
        : [short(filters.from), short(filters.to)].filter(Boolean).join(' – ');
  const periods: MenuItem[] = [
    ...PRESETS.map(([name, days]) =>
      choice(name, t[name], preset?.[0] === name, {
        from: dayOf(daysAgo(days)),
        to: undefined,
      }),
    ),
    choice('all', t.last90, !filters.from && !filters.to, { from: undefined, to: undefined }),
    {
      id: 'custom',
      label: t.custom,
      checked: Boolean((filters.from || filters.to) && !preset),
      onSelect: () => setRanging(true),
    },
  ];

  const selected = accounts.find(({ id }) => id === filters.account);

  return (
    // biome-ignore lint/a11y/useSemanticElements: buttons that go together, not form fields.
    <div role="group" aria-label={t.filters} className="flex flex-wrap gap-2">
      <Pick
        label={filters.account ? (selected?.name ?? t.thisPerson) : t.everyone}
        items={people}
        search
      />
      <Pick
        label={filters.via ? t.throughArtemis : filters.app ? appName(filters.app) : t.allApps}
        items={places}
      />
      <Pick
        label={filters.action ? words.action(filters.action) : t.allActions}
        items={actions}
        search
      />
      <Pick
        label={
          filters.level === 'warn' ? t.warnings : filters.level === 'error' ? t.errors : t.allLevels
        }
        items={levels}
      />
      <Pick label={period} items={periods} />
      {Object.keys(filters).length > 0 && (
        <Button variant="bare" size="small" onClick={onClear}>
          {t.clear}
        </Button>
      )}
      {ranging && (
        <RangeDialog
          from={parseDay(filters.from)}
          to={parseDay(filters.to)}
          onClose={() => setRanging(false)}
          onShow={(from, to) => {
            setRanging(false);
            onChange({ from: dayOf(from), to: dayOf(to) });
          }}
        />
      )}
    </div>
  );
}
