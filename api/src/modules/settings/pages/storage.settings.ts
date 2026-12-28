import type { SettingsCall, SettingsDefinition } from '@ismou-workspace/app-server';
import type { Locale, SettingsPage } from '@ismou-workspace/contracts';
import type { TrashService } from '../../data/trash.service';
import type { AccountUsage, AppUsage, UsageService } from '../../data/usage.service';
import { appMedia } from './app-words';
import { type Asking, fileSize } from './settings-kit';

export interface StoragePageOptions {
  usage: Pick<UsageService, 'of' | 'disk'>;
  trash: Pick<TrashService, 'emptyAll'>;
  coreUrl: string;
}

const WORDS = {
  en: {
    title: 'Storage',
    meter: 'Space used',
    used: (used: string, total: string) => `${used} of ${total} used`,
    atLeast: (used: string) => `At least ${used}`,
    unavailable: 'Not available',
    apps: 'By app',
    none: 'No app keeps anything of yours yet.',
    empty: 'Empty all trash',
    emptyTitle: 'Empty all trash?',
    emptyText: (apps: string) =>
      `This permanently deletes everything in the trash in ${apps}. It can't be undone.`,
    emptyConfirm: 'Empty all trash',
    freed: (size: string) => `${size} freed`,
    partly: (size: string, apps: string) => `${size} freed. ${apps} didn't answer.`,
    nothing: 'The trash is already empty',
  },
  fr: {
    title: 'Stockage',
    meter: 'Place utilisée',
    used: (used: string, total: string) => `${used} sur ${total} utilisés`,
    atLeast: (used: string) => `Au moins ${used}`,
    unavailable: 'Indisponible',
    apps: 'Par app',
    none: 'Aucune app ne garde encore rien de vous.',
    empty: 'Vider toutes les corbeilles',
    emptyTitle: 'Vider toutes les corbeilles ?',
    emptyText: (apps: string) =>
      `Tout ce qui est dans les corbeilles de ${apps} sera supprimé définitivement. C’est irréversible.`,
    emptyConfirm: 'Vider toutes les corbeilles',
    freed: (size: string) => `${size} libérés`,
    partly: (size: string, apps: string) => `${size} libérés. ${apps} : pas de réponse.`,
    nothing: 'Les corbeilles sont déjà vides',
  },
} satisfies Record<Locale, unknown>;

const listOf = (names: string[], locale: Locale) => new Intl.ListFormat(locale).format(names);

/** What the account keeps on this server, app by app, and the trash of all of them. */
export function storagePage({ usage, trash, coreUrl }: StoragePageOptions, { current }: Asking) {
  const { id: accountId } = current.account;

  function meter({ bytes, complete }: AccountUsage, free: number, locale: Locale) {
    const words = WORDS[locale];
    const used = fileSize(bytes, locale);
    const total = fileSize(bytes + free, locale);
    return {
      block: 'meter' as const,
      label: words.meter,
      value: bytes,
      max: Math.max(bytes + free, 1),
      text: words.used(complete ? used : words.atLeast(used), total),
    };
  }

  function emptying(apps: AppUsage[], locale: Locale) {
    const words = WORDS[locale];
    // Those holding something, or all that could when none says so: the action says what it found.
    const can = apps.filter(({ canEmpty }) => canEmpty);
    const full = can.filter(({ usage }) => (usage?.trashBytes ?? 0) > 0);
    if (!can.length) return undefined;
    return {
      id: 'empty-trash',
      label: words.empty,
      icon: 'trash',
      tone: 'danger' as const,
      confirm: {
        title: words.emptyTitle,
        text: words.emptyText(
          listOf(
            (full.length ? full : can).map(({ name }) => name),
            locale,
          ),
        ),
        label: words.emptyConfirm,
      },
    };
  }

  async function page({ locale }: SettingsCall): Promise<SettingsPage> {
    const words = WORDS[locale];
    const [held, disk] = await Promise.all([usage.of(accountId), usage.disk()]);
    const sorted = [...held.apps].sort(
      (one, other) => (other.usage?.bytes ?? -1) - (one.usage?.bytes ?? -1),
    );
    const action = emptying(held.apps, locale);
    return {
      title: words.title,
      blocks: [
        meter(held, disk?.freeBytes ?? 0, locale),
        {
          block: 'list',
          id: 'apps',
          title: words.apps,
          items: sorted.map((app) => ({
            id: app.id,
            title: app.name,
            description: app.usage ? fileSize(app.usage.bytes, locale) : words.unavailable,
            media: appMedia(app, coreUrl),
          })),
          empty: { title: words.none },
        },
      ],
      ...(action && { actions: [action] }),
    };
  }

  return {
    entries: (locale: Locale) => [{ label: WORDS[locale].title, page: 'storage' }],

    page: { page } satisfies SettingsDefinition['pages'][string],

    actions: {
      'empty-trash': async ({ locale }) => {
        const words = WORDS[locale];
        const { bytes, failed } = await trash.emptyAll(accountId);
        const freed = fileSize(bytes, locale);
        if (failed.length) return { message: words.partly(freed, listOf(failed, locale)) };
        return { message: bytes > 0 ? words.freed(freed) : words.nothing };
      },
    } satisfies SettingsDefinition['actions'],
  };
}
