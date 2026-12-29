import type { SettingsPage, SettingsStatus } from '@ismou-workspace/contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  AppIcon,
  Avatar,
  FolderGrid,
  SettingsCard,
  type SettingsCardProps,
} from '@ismou-workspace/ui';
import { ClockCounterClockwiseIcon, HardDrivesIcon, type Icon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { useHasPermission } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { CORE_ADMINISTRATION, fetchCoreStatus } from '../../api/admin.api';
import { fetchSettingsPage } from '../../api/settings.api';
import { useEnrolledApps, useInstallations } from '../../api/use-admin';
import { useSettingsApps } from '../../api/use-settings-apps';
import { CORE_STATUS_QUERY_KEY } from '../ismou/use-core-update';
import { settingsPath } from '../renderer/settings-path';
import { useMedia } from '../renderer/use-media';
import { settingsPageKey } from '../renderer/use-settings-page';

type Card = Omit<SettingsCardProps, 'onOpen' | 'href' | 'app' | 'src' | 'icon' | 'scene'> & {
  id: string;
  to: string;
  src?: string;
  icon?: Icon;
  /** The card's drawing, when it previews what the card holds. */
  scene?: ReactNode;
};

/** The apps that lead the front, in this order; the others follow in the launcher's order. */
const LEADING_APPS = ['artemis', 'mail', 'google', 'office'];
/** How many faces and app icons a card's scene stacks. */
const STACKED = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A backup's id is the moment it was made: `2026-12-28T03-00-00Z`. */
const madeAt = (id: string) => Date.parse(id.replace(/T(\d\d)-(\d\d)-(\d\d)Z$/, 'T$1:$2:$3Z'));

/** What the Backup card says, read off the Backup page. */
function backupState(page: SettingsPage, now = Date.now()) {
  const list = page.blocks.find((block) => block.block === 'list' && block.id === 'backups');
  const latest = list?.block === 'list' ? list.items[0] : undefined;
  return {
    last: latest && { title: latest.title, recent: now - madeAt(latest.id) < DAY_MS },
    failed: page.blocks.some((block) => block.block === 'notice' && block.tone === 'danger'),
  };
}

/** Ismou's version without its patch number: the figure of its card. */
const majorMinor = (version: string) => version.split('.').slice(0, 2).join('.');

const badgeOf = (status: SettingsStatus | undefined) =>
  status && (status.tone === 'warning' || status.tone === 'danger' || status.tone === 'success')
    ? { badge: { label: status.label, tone: status.tone } }
    : {};

/** What this account may administer, each card with one line of state. */
export function useAdminCards(): Card[] {
  const t = useMessages().admin.cards;
  const locale = useLocale();
  const readsPeople = useHasPermission('admin:accounts:read');
  const readsApps = useHasPermission('admin:apps:read');
  const writesApps = useHasPermission('admin:apps:write');
  const readsLog = useHasPermission('admin:logs:read');

  const index = useSettingsApps().data?.apps ?? [];
  const leading = (id: string) => LEADING_APPS.indexOf(id);
  const ordered = [...index].sort((a, b) => {
    const rank = (id: string) => (leading(id) < 0 ? LEADING_APPS.length : leading(id));
    return rank(a.id) - rank(b.id);
  });
  const apps = useEnrolledApps(readsApps).data?.apps;
  const installations = useInstallations(readsApps).data?.installations;
  const status = useQuery({
    queryKey: CORE_STATUS_QUERY_KEY,
    queryFn: ({ signal }) => fetchCoreStatus(false, signal),
    enabled: readsApps,
  }).data;
  const backup = useQuery({
    queryKey: settingsPageKey(CORE_ADMINISTRATION, 'backup', undefined, locale),
    queryFn: ({ signal }) => fetchSettingsPage(CORE_ADMINISTRATION, 'backup', undefined, signal),
    enabled: writesApps,
    retry: false,
  }).data;

  const people = useQuery({
    queryKey: settingsPageKey(CORE_ADMINISTRATION, 'people', undefined, locale),
    queryFn: ({ signal }) => fetchSettingsPage(CORE_ADMINISTRATION, 'people', undefined, signal),
    enabled: readsPeople,
    retry: false,
  }).data;
  const faces = useMedia(
    (people?.blocks ?? []).flatMap((block) =>
      block.block === 'list' && block.id === 'people'
        ? block.items.slice(0, STACKED).map((item) => item.media)
        : [],
    ),
  );

  const cards: Card[] = [];
  const core = index.find(({ id }) => id === CORE_ADMINISTRATION.appId)?.scopes.administration;
  if (readsPeople) {
    const shown = (people?.blocks ?? []).flatMap((block) =>
      block.block === 'list' && block.id === 'people' ? block.items.slice(0, STACKED) : [],
    );
    cards.push({
      id: 'people',
      name: t.people,
      state: core?.state === 'ready' ? core.overview.summary : '',
      tint: 'mint',
      to: CORE_WEB_PATHS.adminPeople,
      scene: (
        <span className="flex">
          {shown.map((item, index) => {
            const media = faces(item.media);
            return (
              media &&
              'person' in media && (
                <Avatar
                  key={item.id}
                  {...media.person}
                  size={56}
                  className={`ring-2 ring-white ${index ? '-ml-3' : ''}`}
                />
              )
            );
          })}
        </span>
      ),
    });
  }
  if (readsApps) {
    const updates = installations?.filter(
      ({ update }) => update?.compatibility === 'compatible',
    ).length;
    const stacked = index.filter(({ id }) => id !== CORE_ADMINISTRATION.appId).slice(0, STACKED);
    cards.push(
      {
        id: 'apps',
        name: t.apps,
        state: updates === undefined ? '' : updates ? t.updates(updates) : t.upToDate,
        tint: 'blue',
        to: CORE_WEB_PATHS.adminApps,
        scene: (
          <span className="flex">
            {stacked.map((app, index) => (
              <AppIcon
                key={app.id}
                src={app.iconUrl}
                size={56}
                className={`ring-3 ring-white ${index ? '-ml-3.5' : ''}`}
              />
            ))}
          </span>
        ),
        ...(apps?.some((app) => app.pendingUpdate) && {
          badge: { label: t.toReview, tone: 'warning' as const },
        }),
      },
      {
        id: 'ismou',
        name: 'Ismou',
        state:
          status?.release.status === 'available'
            ? t.coreAvailable(status.release.version)
            : status
              ? t.coreUpToDate
              : '',
        tint: 'lilac',
        to: CORE_WEB_PATHS.adminIsmou,
        scene: (
          // The figure is the card's drawing: the name and the state say it in words.
          <b aria-hidden className="text-display phone:text-display-phone">
            {status && majorMinor(status.version)}
          </b>
        ),
      },
    );
  }
  for (const app of ordered) {
    const scope = app.scopes.administration;
    if (app.id === CORE_ADMINISTRATION.appId || !scope || scope.state === 'not-allowed') continue;
    cards.push({
      id: app.id,
      name: app.name,
      src: app.iconUrl,
      state: scope.state === 'ready' ? scope.overview.summary : t.silent,
      tint: app.tint ?? 'blue',
      to: settingsPath({ appId: app.id, scope: 'administration' }, 'main'),
      ...(scope.state === 'ready' && badgeOf(scope.overview.attention)),
    });
  }
  if (writesApps) {
    const state = backup && backupState(backup);
    cards.push({
      id: 'backup',
      icon: HardDrivesIcon,
      name: t.backup,
      state: !state
        ? ''
        : !state.last
          ? t.never
          : state.last.recent
            ? t.lastNight
            : state.last.title,
      tint: 'butter',
      to: CORE_WEB_PATHS.adminBackup,
      ...(state?.failed && { badge: { label: t.failed, tone: 'danger' as const } }),
    });
  }
  if (readsLog) {
    cards.push({
      id: 'activity',
      icon: ClockCounterClockwiseIcon,
      name: t.activity,
      state: t.activityLine,
      tint: 'peach',
      to: CORE_WEB_PATHS.adminActivity,
    });
  }
  return cards;
}

export function AdminCards({ cards }: { cards: Card[] }) {
  const navigate = useNavigate();
  return (
    <FolderGrid>
      {cards.map(({ id, to, src, icon, scene, ...card }) => (
        <SettingsCard
          key={id}
          {...card}
          {...(scene !== undefined ? { scene } : src ? { src } : { icon: icon as Icon })}
          onOpen={() => void navigate(to)}
        />
      ))}
    </FolderGrid>
  );
}
