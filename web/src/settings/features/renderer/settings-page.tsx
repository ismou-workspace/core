import { useLauncher } from '@ismou-workspace/app-react';
import {
  type CORE_PERMISSIONS,
  fillPath,
  type SettingsBlock,
  type SettingsLink,
  type SettingsListItem,
  type SettingsPage,
  type SettingsValue,
} from '@ismou-workspace/contracts';
import { CORE_SETTINGS_APP_ID, CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { Notice, SettingColumns, usePageTitle } from '@ismou-workspace/ui';
import { ApiError, navigateToUrl } from '@ismou-workspace/web-kit';
import { type ReactNode, useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useMessages } from '../../../translations';
import { fetchSettingsOptions, type SettingsTarget } from '../../api/settings.api';
import { useSettingsApps } from '../../api/use-settings-apps';
import { type SettingsPlaceId, useSettingsHead } from '../layout/settings-head';
import { ActionDialog } from './actions/action-dialog';
import { ActionRows } from './actions/actions';
import { useActionFlow } from './actions/use-action-flow';
import { PageBlocks } from './blocks/blocks';
import { type Renderer, RendererContext } from './renderer-context';
import { parentPath, type SettingsPlace, settingsPath } from './settings-path';
import { SettingsState, type SettingsStateOf } from './settings-states';
import { useFieldHighlight } from './use-field-highlight';
import { useOnline } from './use-online';
import { useSettingsPage } from './use-settings-page';
import { fieldKey, valuesOf } from './values';

/** The address's parameter naming the item read on a page of its own: `<list>:<item>`. */
export const ITEM_PARAM = 'item';

export interface SettingsPageViewProps extends SettingsTarget {
  /** The page's name (`main` by default). */
  page?: string;
  /** What it is about (`?of=`). */
  of?: string | undefined;
  /** Above the blocks: the account's photo. */
  head?: ReactNode;
  /** A group of the page drawn by the page, after the blocks, in their columns. */
  after?: ReactNode;
  /** After the page: what is not a group (dialogs). */
  children?: ReactNode;
  /** Told of a toggle or choice as the person makes it, within their click. */
  onPick?: (field: string, value: SettingsValue) => void;
}

/** The right Ismou's own administration pages take to read, and an app's to change. */
function rightOf(appId: string, page: string): (typeof CORE_PERMISSIONS)[number] {
  if (appId !== CORE_SETTINGS_APP_ID) return 'admin:apps:write';
  return page === 'people' ? 'admin:accounts:read' : 'admin:apps:read';
}

/** The item `?item=` names, when it holds blocks of its own. */
function itemIn(
  blocks: readonly SettingsBlock[],
  list: string,
  id: string,
): SettingsListItem | undefined {
  for (const block of blocks) {
    const found =
      block.block === 'list'
        ? block.id === list
          ? block.items.find((item) => item.id === id)
          : undefined
        : block.block === 'section'
          ? itemIn(block.blocks ?? [], list, id)
          : block.block === 'more'
            ? itemIn(block.blocks, list, id)
            : block.block === 'views'
              ? itemIn(
                  block.views.flatMap((view) => view.blocks),
                  list,
                  id,
                )
              : undefined;
    if (found) return found;
  }
  return undefined;
}

/**
 * A page of an app's settings, or of Ismou's own: read, drawn with the design system, changed as
 * the person touches it. The frame (words, bar) is the layout's.
 */
export function SettingsPageView({
  appId,
  scope,
  page = 'main',
  of,
  head,
  after,
  children,
  onPick,
}: SettingsPageViewProps) {
  const t = useMessages().renderer;
  const target = useMemo(() => ({ appId, scope }), [appId, scope]);
  const online = useOnline();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [search, setSearch] = useSearchParams();
  const place: SettingsPlace = pathname.startsWith('/settings/sources') ? 'sources' : 'apps';
  const own = appId === CORE_SETTINGS_APP_ID;

  const apps = useSettingsApps();
  const launcher = useLauncher();
  const app = apps.data?.apps.find((one) => one.id === appId);
  const entry = launcher.data?.entries.find((one) => one.id === appId);
  const name = own ? undefined : (app?.name ?? entry?.name ?? appId);
  // An app's pages take its light; Ismou's own, and administration's, stay neutral.
  const tint =
    own || scope === 'administration' ? undefined : (app?.tint ?? entry?.tint ?? undefined);
  // The place the page is in: the head's trail.
  const trail: SettingsPlaceId = scope === 'administration' ? 'admin' : own ? 'account' : place;

  const settings = useSettingsPage(target, page, of);
  const { query } = settings;

  const goTo = useCallback(
    (to: string, about: string | undefined) => {
      void navigate(settingsPath(target, to, about, place));
    },
    [navigate, target, place],
  );
  const follow = useCallback(
    (link: SettingsLink) => {
      if ('page' in link) goTo(link.page, link.of);
      else if ('url' in link) window.open(link.url, '_blank', 'noopener');
      else if (link.path.startsWith('/settings')) void navigate(link.path);
      else navigateToUrl(new URL(link.path, window.location.origin).href);
    },
    [goTo, navigate],
  );

  const actions = useActionFlow({
    target,
    of,
    offline: !online,
    follow,
    goTo,
    enqueue: settings.enqueue,
    done: async () => {
      settings.changed();
      await settings.reload();
    },
  });

  const data: SettingsPage | undefined = query.data;
  const [list, ...rest] = (search.get(ITEM_PARAM) ?? '').split(':');
  const opened = data && list ? itemIn(data.blocks, list, rest.join(':')) : undefined;
  const blocks = opened?.details ?? data?.blocks ?? [];
  const item = opened && list ? { list, item: opened.id } : undefined;
  const title = opened?.title ?? data?.title;
  // The tab says where one is, and whose page it is when it is an app's.
  usePageTitle(title ?? name);
  // What `when` reads is by field id, whereas what is typed is kept by its place.
  const prefix = item ? fieldKey('', item) : '';
  const typed = Object.fromEntries(
    Object.entries(settings.overrides)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key.slice(prefix.length), value]),
  );
  useFieldHighlight(data !== undefined);

  const status = query.error instanceof ApiError ? query.error.status : undefined;
  const notAllowed = app?.scopes[scope]?.state === 'not-allowed';
  const retry = () => void query.refetch();
  let state: SettingsStateOf | undefined;
  if (notAllowed && name) {
    // The launcher leaves sources out: theirs is opened through the core.
    const source = app?.place === 'sources';
    const url = source ? fillPath(CORE_WEB_API_PATHS.appSignIn, { appId }) : entry?.url;
    state = { kind: 'openFirst', app: name, url };
  } else if (status === 404) state = { kind: 'notFound' };
  else if (status === 401) state = { kind: 'signedOut' };
  else if (!data) {
    if (query.isPending) state = { kind: 'loading' };
    else if (status === 403) state = { kind: 'noRight', right: rightOf(appId, page) };
    else if (status === 502 && name) state = { kind: 'silent', app: name, onRetry: retry };
    else state = { kind: 'broken', onRetry: retry };
  }

  const renderer: Renderer = {
    target,
    page,
    of,
    appName: name,
    offline: !online,
    item,
    values: valuesOf(blocks, typed),
    overrides: settings.overrides,
    errors: settings.errors,
    running: actions.running,
    change: (field, value, on) => {
      if ('id' in field) onPick?.(String(field.id), value);
      settings.change(field, value, on);
    },
    act: (action, on) => actions.start(action, on ?? item),
    follow,
    search: (field, text, form) =>
      fetchSettingsOptions(target, page, field, of, text, form).then(({ options }) => options),
    openItem: ({ list: of, item }) =>
      setSearch((params) => {
        const next = new URLSearchParams(params);
        next.set(ITEM_PARAM, `${of}:${item}`);
        next.delete('field');
        return next;
      }),
    reorder: settings.reorder,
  };

  const up = opened
    ? () =>
        setSearch((params) => {
          const next = new URLSearchParams(params);
          next.delete(ITEM_PARAM);
          return next;
        })
    : page !== 'main'
      ? () => void navigate(parentPath(pathname) ?? pathname)
      : undefined;

  // The head is the layout's: a thing's name, its trail, its back (an item's, else the page above).
  // A place's own page (Account, or Ismou's settings at its root) has none: the places stay.
  const topLevel = own && scope === 'account' && page === 'main' && !opened;
  useSettingsHead(
    topLevel
      ? null
      : {
          title: title ?? name ?? '',
          trail,
          ...(tint && { tint }),
          ...(up && { back: up }),
        },
  );

  return (
    <div className="grid w-full min-w-0 gap-7">
      {state ? (
        <SettingsState state={state} />
      ) : (
        data && (
          <RendererContext.Provider value={renderer}>
            {(!online || (!opened && data.description) || head) && (
              <SettingColumns>
                <div className="grid gap-7">
                  {!online && <Notice tone="warning" title={t.offline} />}
                  {head}
                  {!opened && data.description && <p className="text-grey">{data.description}</p>}
                </div>
              </SettingColumns>
            )}
            <PageBlocks blocks={blocks} after={after} />
            {!opened && data.actions && (
              <SettingColumns>
                <ActionRows actions={data.actions} />
              </SettingColumns>
            )}
            {children}
            <ActionDialog actions={actions} />
          </RendererContext.Provider>
        )
      )}
    </div>
  );
}
