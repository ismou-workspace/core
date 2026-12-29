import type { SettingsCall, SettingsDefinition } from '@ismou-workspace/app-server';
import type {
  Locale,
  SettingsAction,
  SettingsBlock,
  SettingsListItem,
  SettingsPage,
  SettingsStatus,
} from '@ismou-workspace/contracts';
import {
  CORE_PAGE_PATHS,
  type EnrolledApp,
  type EnrolledNativeClient,
  type Installation,
  NativeClientEnrollmentSchema,
} from '@ismou-workspace/core-contracts';
import { FieldError } from '@ismou-workspace/server-kit';
import type { AppService } from '../../apps/app.service';
import type { MarketplaceService } from '../../marketplace/marketplace.service';
import type { NativeClientService } from '../../native-clients/native-client.service';
import { appMedia } from './app-words';
import { type Asking, onDay, rightsOf } from './settings-kit';

export interface AppsPageOptions {
  appService: Pick<AppService, 'list' | 'reorder'>;
  marketplaceService: Pick<MarketplaceService, 'listInstallations' | 'unreachableHosts' | 'update'>;
  nativeClientService: Pick<NativeClientService, 'list' | 'enroll' | 'revoke' | 'restore'>;
  coreUrl: string;
}

const WORDS = {
  en: {
    title: 'Apps',
    updates: (count: number) => (count === 1 ? '1 update available' : `${count} updates available`),
    updatesText: 'Each app restarts in a few seconds. Nothing updates without your approval.',
    needsNewer: (app: string) => `${app} needs a newer Ismou`,
    needsNewerText: 'Update Ismou first.',
    updateAll: 'Update all',
    updating: 'The apps are updating, each restarts in a few seconds',
    view: 'View',
    orderNote: 'This order applies to everyone. Change it from an app’s page.',
    unreachable: (hosts: string) => `${hosts} don’t reach this server.`,
    order: 'In app switcher order',
    noApp: 'No app yet',
    version: (version: string) => `Version ${version}`,
    review: 'To review',
    update: 'Update',
    failed: "Didn't start",
    clients: 'On phones and computers',
    builtIn: 'Included with Ismou',
    added: (date: string) => `Added ${date}`,
    devices: (count: number) => (count === 1 ? '1 device signed in' : `${count} devices signed in`),
    remove: 'Remove',
    removeTitle: (name: string) => `Remove ${name}?`,
    removeText: (count: number) =>
      count === 1 ? '1 device will be signed out.' : `${count} devices will be signed out.`,
    removed: 'Removed. Nobody can sign in to it',
    again: 'Enroll again',
    allowed: (name: string) => `${name} is allowed again. People need to sign in once more`,
    add: 'Add another app',
    addText: 'Paste the manifest of an app installed on phones or computers.',
    manifest: 'Manifest',
    invalid: "This isn't a valid manifest.",
    submit: 'Add',
    addedToast: (name: string) => `${name} added`,
  },
  fr: {
    title: 'Apps',
    updates: (count: number) => (count === 1 ? '1 mise à jour' : `${count} mises à jour`),
    updatesText:
      'Chaque app redémarre en quelques secondes. Rien ne se met à jour sans votre accord.',
    needsNewer: (app: string) => `${app} demande un Ismou plus récent`,
    needsNewerText: 'Mettez d’abord Ismou à jour.',
    updateAll: 'Tout mettre à jour',
    updating: 'Les apps se mettent à jour, chacune redémarre en quelques secondes',
    view: 'Voir',
    orderNote: 'Cet ordre vaut pour tout le monde. Changez-le depuis la page d’une app.',
    unreachable: (hosts: string) => `${hosts} ne mènent pas à ce serveur.`,
    order: 'Dans l’ordre du sélecteur',
    noApp: 'Aucune app pour l’instant',
    version: (version: string) => `Version ${version}`,
    review: 'À relire',
    update: 'Mettre à jour',
    failed: 'N’a pas démarré',
    clients: 'Sur les téléphones et les ordinateurs',
    builtIn: 'Fournie avec Ismou',
    added: (date: string) => `Ajoutée le ${date}`,
    devices: (count: number) =>
      count === 1 ? '1 appareil connecté' : `${count} appareils connectés`,
    remove: 'Retirer',
    removeTitle: (name: string) => `Retirer ${name} ?`,
    removeText: (count: number) =>
      count === 1 ? '1 appareil sera déconnecté.' : `${count} appareils seront déconnectés.`,
    removed: 'Retirée. Personne ne peut s’y connecter',
    again: 'Accepter à nouveau',
    allowed: (name: string) => `${name} est de nouveau acceptée. Il faudra s’y reconnecter`,
    add: 'Ajouter une autre app',
    addText: 'Collez le manifeste d’une app installée sur des téléphones ou des ordinateurs.',
    manifest: 'Manifeste',
    invalid: 'Ce n’est pas un manifeste valide.',
    submit: 'Ajouter',
    addedToast: (name: string) => `${name} ajoutée`,
  },
} satisfies Record<Locale, unknown>;

/** The apps in the switcher's order, and the clients people install on their devices. */
export function appsPage(
  { appService, marketplaceService, nativeClientService, coreUrl }: AppsPageOptions,
  asking: Asking,
) {
  const { id: myId } = asking.current.account;
  const rights = rightsOf(asking, 'admin:apps:read', 'admin:apps:write');

  function statusOf(
    app: EnrolledApp,
    installation: Installation | undefined,
    locale: Locale,
  ): SettingsStatus | undefined {
    const words = WORDS[locale];
    if (installation?.state === 'failed') return { tone: 'danger', label: words.failed };
    if (app.pendingUpdate) return { tone: 'warning', label: words.review };
    if (installation?.update) return { tone: 'info', label: words.update };
    return undefined;
  }

  /** An address as people read it: `home.example/apps/mail`. */
  const addressOf = (url: string) => {
    const { host, pathname } = new URL(url);
    return `${host}${pathname === '/' ? '' : pathname.replace(/\/$/, '')}`;
  };

  function appItem(
    app: EnrolledApp,
    installation: Installation | undefined,
    locale: Locale,
  ): SettingsListItem {
    const status = statusOf(app, installation, locale);
    return {
      id: app.id,
      title: app.name,
      description: installation
        ? `${installation.version}, ${addressOf(app.url)}`
        : addressOf(app.url),
      media: appMedia(app, coreUrl),
      ...(status && { status }),
      to: { page: 'app', of: app.id },
    };
  }

  function unenrolledItem(installation: Installation, locale: Locale): SettingsListItem {
    const words = WORDS[locale];
    return {
      id: installation.appId,
      title: installation.name,
      description: installation.version,
      media: { icon: 'squares-four' },
      ...(installation.state === 'failed' && {
        status: { tone: 'danger', label: words.failed },
      }),
      to: { page: 'app', of: installation.appId },
    };
  }

  function clientItem(client: EnrolledNativeClient, locale: Locale): SettingsListItem {
    const words = WORDS[locale];
    const origin = client.builtIn
      ? words.builtIn
      : words.added(onDay(new Date(client.enrolledAt), locale));
    const media = { icon: 'device-mobile' };
    if (client.removedAt) {
      return {
        id: client.id,
        title: client.name,
        description: words.removed,
        media,
        ...(rights.writes && {
          actions: [{ id: 'restore-client', label: words.again }],
        }),
      };
    }
    return {
      id: client.id,
      title: client.name,
      description: `${origin} · ${words.devices(client.devices)}`,
      media,
      ...(rights.writes && {
        actions: [
          {
            id: 'remove-client',
            label: words.remove,
            tone: 'danger',
            confirm: {
              title: words.removeTitle(client.name),
              text: words.removeText(client.devices),
              label: words.remove,
            },
          },
        ],
      }),
    };
  }

  function enrollAction(locale: Locale): SettingsAction {
    const words = WORDS[locale];
    return {
      id: 'enroll-client',
      label: words.add,
      icon: 'plus',
      form: {
        title: words.add,
        text: words.addText,
        submit: words.submit,
        blocks: [
          {
            block: 'section',
            fields: [
              {
                kind: 'text',
                id: 'manifest',
                label: words.manifest,
                value: '',
                format: 'code',
                lines: 12,
                required: true,
              },
            ],
          },
        ],
      },
    };
  }

  async function page({ locale }: SettingsCall): Promise<SettingsPage> {
    rights.requireRead();
    const words = WORDS[locale];
    const installations = new Map(
      (await marketplaceService.listInstallations()).map((each) => [each.appId, each]),
    );
    const apps = appService.list();
    // Installed, but never enrolled (it didn't start): listed all the same, to be managed.
    const unenrolled = [...installations.values()].filter(
      ({ appId }) => !apps.some(({ id }) => id === appId),
    );
    const updates = [...installations.values()].filter(
      ({ update }) => update?.compatibility === 'compatible',
    ).length;
    const unreachable = await marketplaceService.unreachableHosts();
    const notices: SettingsBlock[] = [
      ...(unreachable.length
        ? [
            {
              block: 'notice' as const,
              tone: 'warning' as const,
              title: words.unreachable(
                new Intl.ListFormat(locale, { type: 'conjunction' }).format(unreachable),
              ),
            },
          ]
        : []),
      ...(updates
        ? [
            {
              block: 'notice' as const,
              tone: 'info' as const,
              title: words.updates(updates),
              text: words.updatesText,
              ...(rights.writes && {
                action: { id: 'update-all', label: words.updateAll },
              }),
            },
          ]
        : []),
      ...[...installations.values()]
        .filter(({ update }) => update && update.compatibility !== 'compatible')
        .map(({ name }) => ({
          block: 'notice' as const,
          tone: 'warning' as const,
          title: words.needsNewer(name),
          text: words.needsNewerText,
          action: { id: 'view-ismou', label: words.view, to: { path: CORE_PAGE_PATHS.adminIsmou } },
        })),
    ];
    return {
      title: words.title,
      blocks: [
        ...notices,
        {
          block: 'list',
          id: 'apps',
          title: words.order,
          note: words.orderNote,
          items: [
            ...apps.map((app) => appItem(app, installations.get(app.id), locale)),
            ...unenrolled.map((each) => unenrolledItem(each, locale)),
          ],
          empty: { title: words.noApp },
          ...(rights.writes && { reorder: true as const }),
        },
        {
          block: 'list',
          id: 'clients',
          title: words.clients,
          items: nativeClientService.list().map((client) => clientItem(client, locale)),
          ...(rights.writes && { actions: [enrollAction(locale)] }),
        },
      ],
    };
  }

  return {
    entries(locale: Locale) {
      return [
        { label: WORDS[locale].title, page: 'apps' },
        ...appService.list().map(({ id, name }) => ({ label: name, page: 'app', of: id })),
      ];
    },

    page: {
      page,
      /** The order of the switcher: every enrolled app, once. Apps not enrolled keep their place. */
      orders: {
        apps: ({ items }) => {
          rights.requireWrite();
          const enrolled = new Set(appService.list().map(({ id }) => id));
          appService.reorder(
            items.filter((id) => enrolled.has(id)),
            myId,
          );
        },
      },
    } satisfies SettingsDefinition['pages'][string],

    actions: {
      'update-all': async ({ locale }) => {
        rights.requireWrite();
        const installations = await marketplaceService.listInstallations();
        for (const { appId, update } of installations) {
          if (update?.compatibility === 'compatible') await marketplaceService.update(appId, myId);
        }
        return { message: WORDS[locale].updating };
      },
      'enroll-client': ({ locale, input }) => {
        rights.requireWrite();
        const words = WORDS[locale];
        let manifest: unknown;
        try {
          manifest = JSON.parse(String(input.manifest));
        } catch {
          throw new FieldError({ manifest: words.invalid });
        }
        const parsed = NativeClientEnrollmentSchema.safeParse({ manifest });
        if (!parsed.success) throw new FieldError({ manifest: words.invalid });
        const client = nativeClientService.enroll(parsed.data.manifest, myId);
        return { message: words.addedToast(client.name) };
      },
      'remove-client': ({ locale, item = '' }) => {
        rights.requireWrite();
        nativeClientService.revoke(item, myId);
        return { message: WORDS[locale].removed };
      },
      'restore-client': ({ locale, item = '' }) => {
        rights.requireWrite();
        const client = nativeClientService.restore(item, myId);
        return { message: WORDS[locale].allowed(client.name) };
      },
    } satisfies SettingsDefinition['actions'],
  };
}
