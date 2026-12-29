import type { SettingsCall, SettingsDefinition } from '@ismou-workspace/app-server';
import type {
  Locale,
  SettingsAction,
  SettingsBlock,
  SettingsForm,
  SettingsPage,
} from '@ismou-workspace/contracts';
import { CORE_PAGE_PATHS, type EnrolledApp } from '@ismou-workspace/core-contracts';
import { HTTPException } from 'hono/http-exception';
import type { AppService } from '../../apps/app.service';
import { ARTEMIS_APP_ID } from '../../artemis/platform';
import type { UsageService } from '../../data/usage.service';
import type { EntityTypeService } from '../../entity-types/entity-type.service';
import type { MarketplaceService } from '../../marketplace/marketplace.service';
import { isSensitive, operationName, permissionName, typeName } from './app-words';
import { type Asking, fileSize, onDay, rightsOf } from './settings-kit';

export interface AppPageOptions {
  appService: Pick<AppService, 'list' | 'reorder' | 'revoke' | 'remove'>;
  entityTypeService: Pick<EntityTypeService, 'byId'>;
  usage: Pick<UsageService, 'spaceOfApp'>;
  marketplaceService: Pick<
    MarketplaceService,
    | 'listInstallations'
    | 'listRepositories'
    | 'addRepository'
    | 'removeRepository'
    | 'update'
    | 'restart'
    | 'uninstall'
    | 'restore'
  >;
}

const WORDS = {
  en: {
    version: (version: string, date: string) => `${version}, added ${date}`,
    addedOn: (date: string) => `Added ${date}`,
    artemisLine: 'Assistant in every app',
    assistant: 'Assistant in every app',
    assistantHint: 'The first app in the list that offers an assistant is used',
    inUse: 'Assistant in use',
    failed: (app: string) => `${app} didn't start`,
    retry: 'Try again',
    wantsMore: (app: string) => `${app} wants more permissions`,
    review: 'Review',
    available: (version: string) => `Version ${version} is available`,
    update: 'Update',
    permissions: 'Permissions',
    ownData: 'Only its own data',
    sensitive: 'Sensitive',
    features: 'Features',
    unlisted: 'Not in the app switcher',
    unlistedHint: 'It opens files from the other apps',
    types: 'Content types',
    noTypes: 'No content types',
    address: 'Address',
    identifier: 'Identifier',
    space: 'Space used',
    position: 'Position',
    moveUp: 'Move up',
    moveDown: 'Move down',
    moved: 'Order changed for everyone',
    manage: 'Manage',
    restart: 'Restart',
    restarted: (app: string) => `${app} restarted`,
    log: 'View activity',
    removeRepository: 'Remove the repository',
    removeRepositoryTitle: 'Remove this repository?',
    removeRepositoryText: (app: string) => `${app} keeps running, but gets no more updates.`,
    repositoryRemoved: 'Repository removed',
    remove: 'Remove',
    uninstall: 'Uninstall',
    removeTitle: (app: string) => `Remove ${app}?`,
    uninstallTitle: (app: string) => `Uninstall ${app}?`,
    removeText: 'People lose access to it. What it stores stays.',
    deleteFiles: 'Also delete its files',
    deleteData: 'Also delete its data',
    irreversible: "This can't be undone.",
    removed: (app: string) => `${app} removed`,
    updating: (app: string) => `${app} is updating`,
  },
  fr: {
    version: (version: string, date: string) => `${version}, ajoutée le ${date}`,
    addedOn: (date: string) => `Ajoutée le ${date}`,
    artemisLine: 'Assistant dans toutes les apps',
    assistant: 'Assistant dans toutes les apps',
    assistantHint: 'La première app de la liste qui propose un assistant est utilisée',
    inUse: 'Assistant utilisé',
    failed: (app: string) => `${app} n’a pas démarré`,
    retry: 'Réessayer',
    wantsMore: (app: string) => `${app} demande plus de droits`,
    review: 'Relire',
    available: (version: string) => `La version ${version} est disponible`,
    update: 'Mettre à jour',
    permissions: 'Droits',
    ownData: 'Seulement ses propres données',
    sensitive: 'Sensible',
    features: 'Fonctions',
    unlisted: 'Absente du sélecteur',
    unlistedHint: 'Elle ouvre les fichiers des autres apps',
    types: 'Types de contenu',
    noTypes: 'Aucun type de contenu',
    address: 'Adresse',
    identifier: 'Identifiant',
    space: 'Place utilisée',
    position: 'Position',
    moveUp: 'Monter',
    moveDown: 'Descendre',
    moved: 'Ordre changé pour tout le monde',
    manage: 'Gérer',
    restart: 'Redémarrer',
    restarted: (app: string) => `${app} a redémarré`,
    log: 'Voir l’activité',
    removeRepository: 'Retirer le dépôt',
    removeRepositoryTitle: 'Retirer ce dépôt ?',
    removeRepositoryText: (app: string) =>
      `${app} continue de marcher, mais ne sera plus mise à jour.`,
    repositoryRemoved: 'Dépôt retiré',
    remove: 'Retirer',
    uninstall: 'Désinstaller',
    removeTitle: (app: string) => `Retirer ${app} ?`,
    uninstallTitle: (app: string) => `Désinstaller ${app} ?`,
    removeText: 'Plus personne n’y aura accès. Ce qu’elle garde reste.',
    deleteFiles: 'Supprimer aussi ses fichiers',
    deleteData: 'Supprimer aussi ses données',
    irreversible: 'C’est irréversible.',
    removed: (app: string) => `${app} retirée`,
    updating: (app: string) => `${app} se met à jour`,
  },
} satisfies Record<Locale, unknown>;

const notFound = () => new HTTPException(404, { message: 'Not found.' });

/** One enrolled app (`?of=`): what it may do, where it lives, and what manages it. */
export function appPage(
  { appService, entityTypeService, marketplaceService, usage }: AppPageOptions,
  asking: Asking,
) {
  const { id: myId } = asking.current.account;
  const rights = rightsOf(asking, 'admin:apps:read', 'admin:apps:write');

  const enrolledOf = (of: string | undefined) => appService.list().find(({ id }) => id === of);

  /** The app the page is about, among those enrolled. */
  function appOf(of: string | undefined): EnrolledApp {
    const app = enrolledOf(of);
    if (!app) throw notFound();
    return app;
  }

  /** The same, or one installed that never got enrolled: it is named and managed only. */
  async function subjectOf(of: string | undefined) {
    const app = enrolledOf(of);
    const installation = of ? await installationOf(of) : undefined;
    const id = app?.id ?? installation?.appId;
    const name = app?.name ?? installation?.name;
    if (!id || !name) throw notFound();
    return { id, name, app, installation };
  }

  async function installationOf(appId: string) {
    return (await marketplaceService.listInstallations()).find((each) => each.appId === appId);
  }

  function notices(
    { name, app, installation }: Awaited<ReturnType<typeof subjectOf>>,
    locale: Locale,
  ): SettingsBlock[] {
    const words = WORDS[locale];
    const blocks: SettingsBlock[] = [];
    if (installation?.state === 'failed' || installation?.state === 'waiting') {
      blocks.push({
        block: 'notice',
        tone: 'danger',
        title: words.failed(name),
        ...(installation.error && {
          text: installation.error.trim().split('\n').at(-1)?.slice(0, 2_000),
        }),
        ...(rights.writes &&
          installation.state === 'failed' && {
            action: { id: 'restart', label: words.retry },
          }),
      });
    }
    if (app?.pendingUpdate) {
      const review = `${CORE_PAGE_PATHS.adminApp.replace(':appId', app.id)}?review`;
      blocks.push({
        block: 'notice',
        tone: 'warning',
        title: words.wantsMore(name),
        ...(rights.writes && {
          action: { id: 'review', label: words.review, to: { path: review } },
        }),
      });
    }
    if (installation?.update?.compatibility === 'compatible') {
      blocks.push({
        block: 'notice',
        tone: 'info',
        title: words.available(installation.update.version),
        ...(rights.writes && { action: { id: 'update', label: words.update } }),
      });
    }
    return blocks;
  }

  /** What the app may do, one row each: its text is the row's title. */
  function permissions(app: EnrolledApp, locale: Locale): SettingsBlock {
    const words = WORDS[locale];
    const types = entityTypeService.byId();
    return {
      block: 'list',
      id: 'permissions',
      title: words.permissions,
      items: app.permissions.map((permission, index) => ({
        id: `permission-${index + 1}`,
        title: permissionName(permission, types, locale),
        ...(isSensitive(permission) && {
          status: { tone: 'warning' as const, label: words.sensitive },
        }),
      })),
      empty: { title: words.ownData },
    };
  }

  function contentTypes(app: EnrolledApp, locale: Locale): SettingsBlock {
    const words = WORDS[locale];
    const types = entityTypeService.byId();
    return {
      block: 'list',
      id: 'types',
      title: words.types,
      items: Object.entries(app.provides).flatMap(([typeId, { operations }]) => {
        const type = types.get(typeId);
        if (!type) return [];
        return [
          {
            id: typeId,
            title: `${typeName(type, locale)} v${type.version}`,
            description: operations.map((name) => operationName(type, name, locale)).join(', '),
          },
        ];
      }),
      empty: { title: words.noTypes },
    };
  }

  function removal(name: string, installed: boolean, locale: Locale): SettingsAction {
    const words = WORDS[locale];
    const title = installed ? words.uninstallTitle(name) : words.removeTitle(name);
    const form: SettingsForm = {
      title,
      text: words.removeText,
      submit: installed ? words.uninstall : words.remove,
      blocks: [
        {
          block: 'section',
          fields: [
            {
              kind: 'toggle',
              id: 'delete',
              label: installed ? words.deleteData : words.deleteFiles,
              hint: words.irreversible,
              value: false,
            },
          ],
        },
      ],
    };
    return {
      id: installed ? 'uninstall' : 'remove-app',
      label: installed ? words.uninstall : words.remove,
      icon: 'trash',
      tone: 'danger',
      form,
    };
  }

  async function manage(
    { id, name, installation }: Awaited<ReturnType<typeof subjectOf>>,
    locale: Locale,
  ): Promise<SettingsAction[]> {
    const words = WORDS[locale];
    const actions: SettingsAction[] = [];
    const repository = installation?.repositoryId
      ? (await marketplaceService.listRepositories()).find(
          ({ id }) => id === installation.repositoryId,
        )
      : undefined;
    if (rights.writes && repository && !repository.builtIn) {
      actions.push({
        id: 'remove-repository',
        label: words.removeRepository,
        confirm: {
          title: words.removeRepositoryTitle,
          text: words.removeRepositoryText(name),
          label: words.removeRepository,
        },
      });
    }
    if (rights.writes && installation) {
      actions.push({ id: 'restart', label: words.restart, icon: 'arrows-clockwise' });
    }
    actions.push({
      id: 'log',
      label: words.log,
      to: { path: `${CORE_PAGE_PATHS.adminActivity}?app=${id}` },
    });
    if (rights.writes) actions.push(removal(name, installation !== undefined, locale));
    return actions;
  }

  /** What an enrolled app may do, where it lives and where it stands. */
  function describe(app: EnrolledApp, space: number, locale: Locale): SettingsBlock[] {
    const words = WORDS[locale];
    const apps = appService.list();
    const position = apps.findIndex(({ id }) => id === app.id);
    const unlisted: SettingsBlock = {
      block: 'section',
      title: words.features,
      fields: [{ kind: 'info', id: 'unlisted', label: words.unlisted, value: words.unlistedHint }],
    };
    const order: SettingsBlock = {
      block: 'section',
      title: words.position,
      actions: [
        ...(position > 0 ? [{ id: 'move-up', label: words.moveUp, icon: 'arrow-up' }] : []),
        ...(position < apps.length - 1
          ? [{ id: 'move-down', label: words.moveDown, icon: 'arrow-down' }]
          : []),
      ],
    };
    return [
      permissions(app, locale),
      ...(app.listed ? [] : [unlisted]),
      contentTypes(app, locale),
      {
        block: 'section',
        title: words.address,
        fields: [
          { kind: 'info', id: 'address', label: words.address, value: app.url, copyable: true },
          {
            kind: 'info',
            id: 'identifier',
            label: words.identifier,
            value: app.id,
            copyable: true,
          },
          { kind: 'info', id: 'space', label: words.space, value: fileSize(space, locale) },
        ],
        // Only an address over HTTPS can be linked: the others are copied.
        ...(app.url.startsWith('https:') && {
          actions: [{ id: 'open', label: app.name, to: { url: app.url } }],
        }),
      },
      ...(rights.writes && apps.length > 1 ? [order] : []),
    ];
  }

  /** Artemis is the core's own assistant: no app to install, but its page is the one of an app. */
  function artemisPage(locale: Locale): SettingsPage {
    const words = WORDS[locale];
    return {
      title: 'Artemis',
      description: words.artemisLine,
      blocks: [
        {
          block: 'section',
          title: words.features,
          fields: [
            {
              kind: 'info',
              id: 'assistant',
              label: words.assistant,
              value: words.assistantHint,
              status: { tone: 'success', label: words.inUse },
            },
          ],
        },
      ],
    };
  }

  async function page({ locale, of }: SettingsCall): Promise<SettingsPage> {
    rights.requireRead();
    if (of === ARTEMIS_APP_ID && !enrolledOf(of)) return artemisPage(locale);
    const words = WORDS[locale];
    const subject = await subjectOf(of);
    const { name, app, installation } = subject;
    const added = onDay(
      new Date(app?.enrolledAt ?? installation?.installedAt ?? Date.now()),
      locale,
    );
    return {
      title: name,
      description: installation ? words.version(installation.version, added) : words.addedOn(added),
      blocks: [
        ...notices(subject, locale),
        ...(app ? describe(app, await usage.spaceOfApp(app.id), locale) : []),
        { block: 'section', title: words.manage, actions: await manage(subject, locale) },
      ],
    };
  }

  /** Says it went, and offers Undo when its data was kept. */
  function removed({ id, name }: { id: string; name: string }, deleted: boolean, locale: Locale) {
    return {
      message: WORDS[locale].removed(name),
      goTo: { page: 'apps' },
      ...(!deleted && { undo: { action: 'restore-app', call: { input: { app: id } } } }),
    };
  }

  function move(of: string | undefined, step: -1 | 1, locale: Locale) {
    rights.requireWrite();
    const app = appOf(of);
    const ids = appService.list().map(({ id }) => id);
    const from = ids.indexOf(app.id);
    const to = from + step;
    if (to < 0 || to >= ids.length) return {};
    ids.splice(to, 0, ...ids.splice(from, 1));
    appService.reorder(ids, myId);
    return {
      message: WORDS[locale].moved,
      undo: { action: step < 0 ? 'move-down' : 'move-up', call: { input: {} } },
    };
  }

  return {
    page: { page } satisfies SettingsDefinition['pages'][string],

    actions: {
      'move-up': ({ of, locale }) => move(of, -1, locale),
      'move-down': ({ of, locale }) => move(of, 1, locale),
      restart: async ({ of, locale }) => {
        rights.requireWrite();
        const app = await subjectOf(of);
        await marketplaceService.restart(app.id, myId);
        return { message: WORDS[locale].restarted(app.name) };
      },
      update: async ({ of, locale }) => {
        rights.requireWrite();
        const app = await subjectOf(of);
        await marketplaceService.update(app.id, myId);
        return { message: WORDS[locale].updating(app.name) };
      },
      'remove-repository': async ({ of, locale }) => {
        rights.requireWrite();
        const { installation } = await subjectOf(of);
        const repository = (await marketplaceService.listRepositories()).find(
          ({ id }) => id === installation?.repositoryId,
        );
        if (!repository) throw notFound();
        marketplaceService.removeRepository(repository.id, myId);
        return {
          message: WORDS[locale].repositoryRemoved,
          undo: { action: 'add-repository', call: { input: { url: repository.url } } },
        };
      },
      /** The undo of `remove-repository`. */
      'add-repository': async ({ input }) => {
        rights.requireWrite();
        await marketplaceService.addRepository({ url: String(input.url) }, myId);
        return {};
      },
      'remove-app': ({ of, locale, input }) => {
        rights.requireWrite();
        const app = appOf(of);
        if (input.delete === true) appService.revoke(app.id, myId, true);
        else appService.remove(app.id, myId, { installation: false });
        return removed(app, input.delete === true, locale);
      },
      uninstall: async ({ of, locale, input }) => {
        rights.requireWrite();
        const app = await subjectOf(of);
        await marketplaceService.uninstall(app.id, input.delete === true, myId);
        return removed(app, input.delete === true, locale);
      },
      /** The undo of a removal that kept the data. */
      'restore-app': ({ input }) => {
        rights.requireWrite();
        marketplaceService.restore(String(input.app), myId);
        return {};
      },
    } satisfies SettingsDefinition['actions'],
  };
}
