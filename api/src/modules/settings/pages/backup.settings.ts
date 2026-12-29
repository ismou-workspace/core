import type { SettingsCall, SettingsDefinition } from '@ismou-workspace/app-server';
import {
  isLaterVersion,
  type Locale,
  type SettingsAction,
  type SettingsBlock,
  type SettingsListItem,
  type SettingsPage,
} from '@ismou-workspace/contracts';
import { FieldError } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import {
  type BackupFailure,
  type BackupService,
  RestoreRefused,
} from '../../backups/backup.service';
import type { BackupKeep, BackupManifest } from '../../backups/backup.store';
import type { BackupFrequency } from '../../backups/backup-schedule';
import { type Asking, fileSize, forbidden, rightsOf } from './settings-kit';

/** A key file is a line of base64url. */
const KEY_FILE_BYTES = 1_000;

export interface BackupPageOptions {
  backups: BackupService;
  coreVersion: string;
  /** The core's key, for the administrator to keep. */
  serverKey: Uint8Array;
}

const WORDS = {
  en: {
    title: 'Backup',
    last: 'Last backup',
    verified: (when: string, size: string) => `${when}, ${size}, verified`,
    verifiedSize: (size: string) => `${size}, verified`,
    none: 'No backup yet',
    first: 'The first one runs tonight.',
    now: 'Back up now',
    started: 'Backup started. You can keep working',
    running: (app: string | null) => (app ? `Backing up… ${app}` : 'Backing up…'),
    failed: 'The last backup failed',
    safe: (reason: string) => `${reason} The previous ones are safe.`,
    space: (size: string) => `There isn't enough space: ${size} needed.`,
    sameDisk: 'These backups are on the same disk as Ismou. If it fails, both are lost.',
    notCovered: 'Not covered',
    elsewhere: (apps: string) => `${apps} run elsewhere: back them up there.`,
    schedule: 'Schedule and location',
    frequency: 'Frequency',
    daily: 'Every night',
    weekly: 'Every week',
    keep: 'Keep backups for',
    week: '7 days',
    month: '1 month',
    year: '1 year',
    location: 'Location',
    locationHint: 'A folder on the server',
    cannotWrite: "Ismou can't write in this folder. Mount it in the container first.",
    key: 'Server key',
    keyHint: 'Required to restore a backup',
    recovery: 'Recovery',
    showKey: 'Show the server key?',
    keepKey: 'Store it somewhere other than this server.',
    download: 'Download',
    backups: 'Restore a backup',
    backupsNote: 'Returns all of Ismou to an earlier state',
    latest: 'Latest backup',
    restore: 'Restore',
    restoreTitle: (date: string) => `Restore the backup from ${date}?`,
    restoreText: (when: string) =>
      `All of Ismou goes back to ${when}, for everyone. Anything added since then will be lost, and everyone signs in again.`,
    otherKey: 'This backup needs another server key',
    chooseKey: 'Choose its ismou.key file.',
    keyFile: 'Server key file',
    wrongKey: "This key doesn't open this backup.",
    environmentKey: 'Set SECRET_KEY to that key first.',
    newer: 'Made by a newer Ismou: update first.',
    byHand: 'This Ismou runs without its launcher: restore it by hand.',
    checking: 'Checking the backup…',
    restarting: 'Restarting Ismou…',
    restoreFailed: 'The backup was not restored',
    unchanged: (reason: string) => `${reason} Nothing was changed.`,
  },
  fr: {
    title: 'Sauvegarde',
    last: 'Dernière sauvegarde',
    verified: (when: string, size: string) => `${when}, ${size}, vérifiée`,
    verifiedSize: (size: string) => `${size}, vérifiée`,
    none: 'Aucune sauvegarde',
    first: 'La première aura lieu cette nuit.',
    now: 'Sauvegarder maintenant',
    started: 'Sauvegarde commencée. Vous pouvez continuer',
    running: (app: string | null) => (app ? `Sauvegarde en cours… ${app}` : 'Sauvegarde en cours…'),
    failed: 'La dernière sauvegarde a échoué',
    safe: (reason: string) => `${reason} Les précédentes sont intactes.`,
    space: (size: string) => `Il n’y a pas assez de place : il faut ${size}.`,
    sameDisk:
      'Ces sauvegardes sont sur le même disque qu’Ismou. S’il tombe en panne, tout est perdu.',
    notCovered: 'Non compris',
    elsewhere: (apps: string) => `${apps} tournent ailleurs : sauvegardez-les là-bas.`,
    schedule: 'Programme et emplacement',
    frequency: 'Fréquence',
    daily: 'Chaque nuit',
    weekly: 'Chaque semaine',
    keep: 'Garder',
    week: '7 jours',
    month: '1 mois',
    year: '1 an',
    location: 'Emplacement',
    locationHint: 'Un dossier du serveur',
    cannotWrite: 'Ismou ne peut pas écrire dans ce dossier. Montez-le d’abord dans le conteneur.',
    key: 'Clé du serveur',
    keyHint: 'Nécessaire pour restaurer',
    recovery: 'Récupération',
    showKey: 'Montrer la clé du serveur ?',
    keepKey: 'Gardez-la ailleurs que sur ce serveur.',
    download: 'Télécharger',
    backups: 'Restaurer une sauvegarde',
    latest: 'Dernière sauvegarde',
    backupsNote: 'Ramène tout Ismou à un état antérieur',
    restore: 'Restaurer',
    restoreTitle: (date: string) => `Restaurer la sauvegarde du ${date} ?`,
    restoreText: (when: string) =>
      `Tout Ismou revient à ${when}, pour tout le monde. Ce qui a été ajouté depuis sera perdu, et chacun devra se reconnecter.`,
    otherKey: 'Cette sauvegarde demande une autre clé',
    chooseKey: 'Choisissez son fichier ismou.key.',
    keyFile: 'Fichier de la clé du serveur',
    wrongKey: 'Cette clé n’ouvre pas cette sauvegarde.',
    environmentKey: 'Donnez d’abord cette clé à SECRET_KEY.',
    newer: 'Faite par un Ismou plus récent : mettez d’abord à jour.',
    byHand: 'Cet Ismou tourne sans son lanceur : restaurez-le à la main.',
    checking: 'Vérification de la sauvegarde…',
    restarting: 'Redémarrage d’Ismou…',
    restoreFailed: 'La sauvegarde n’a pas été restaurée',
    unchanged: (reason: string) => `${reason} Rien n’a été changé.`,
  },
} satisfies Record<Locale, unknown>;

/** While a copy or a restore runs, the page is read again this often. */
const REFRESH_SECONDS = 5;
/** Backups listed at once. */
const LISTED = 50;

const whenOf = (date: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(date),
  );

const sizeOf = ({ databases, files }: BackupManifest) =>
  databases.reduce((total, { bytes }) => total + bytes, files.bytes);

/** The backups of the whole instance: an administrator of apps reads and runs them. */
export function backupPage({ backups, serverKey, coreVersion }: BackupPageOptions, asking: Asking) {
  const { id: myId } = asking.current.account;
  // What a backup holds is everyone's: reading takes the right to change.
  const rights = rightsOf(asking, 'admin:apps:write', 'admin:apps:write');

  const reasonOf = (failure: BackupFailure, locale: Locale) =>
    failure.needed === undefined
      ? failure.reason
      : WORDS[locale].space(fileSize(failure.needed, locale));

  async function notices([latest]: BackupManifest[], locale: Locale): Promise<SettingsBlock[]> {
    const words = WORDS[locale];
    const blocks: SettingsBlock[] = [];
    const running = backups.running();
    const failure = backups.lastFailure();
    if (running) {
      blocks.push({ block: 'notice', tone: 'info', title: words.running(running.app) });
    } else if (failure) {
      blocks.push({
        block: 'notice',
        tone: 'danger',
        title: words.failed,
        text: words.safe(reasonOf(failure, locale)).slice(0, 2_000),
      });
    }
    if (await backups.onSameDisk()) {
      blocks.push({ block: 'notice', tone: 'warning', title: words.sameDisk });
    }
    if (latest?.notCovered.length) {
      const names = latest.notCovered.map(({ name }) => name);
      blocks.push({
        block: 'notice',
        tone: 'info',
        title: words.notCovered,
        text: words.elsewhere(new Intl.ListFormat(locale).format(names)),
      });
    }
    return blocks;
  }

  function itemOf(manifest: BackupManifest, locale: Locale): SettingsListItem {
    const words = WORDS[locale];
    const when = whenOf(manifest.createdAt, locale);
    const newer = isLaterVersion(manifest.coreVersion, coreVersion);
    const refused = !backups.canRestore() ? words.byHand : newer ? words.newer : undefined;
    const title = words.restoreTitle(when);
    const text = words.restoreText(when);
    return {
      id: manifest.id,
      title: when,
      description: newer ? words.newer : fileSize(sizeOf(manifest), locale),
      actions: [
        {
          id: 'restore',
          label: words.restore,
          icon: 'clock-counter-clockwise',
          ...(refused && { disabled: refused }),
          ...(backups.needsKey(manifest)
            ? {
                form: {
                  title: words.otherKey,
                  text: `${words.chooseKey} ${text}`,
                  submit: words.restore,
                  blocks: [
                    {
                      block: 'section' as const,
                      fields: [
                        {
                          kind: 'file' as const,
                          id: 'key',
                          label: words.keyFile,
                          accept: '.key',
                          maxBytes: KEY_FILE_BYTES,
                          required: true,
                        },
                      ],
                    },
                  ],
                },
              }
            : { confirm: { title, text, label: words.restore } }),
        },
      ],
    };
  }

  const itemsFrom = (list: BackupManifest[], from: number, locale: Locale) => ({
    items: list.slice(from, from + LISTED).map((manifest) => itemOf(manifest, locale)),
    ...(from + LISTED < list.length && { cursor: String(from + LISTED) }),
  });

  /** Where a restore stands, or why the last one failed. */
  function restoreBlocks(locale: Locale): SettingsBlock[] {
    const words = WORDS[locale];
    const { step, failure } = backups.restoreState();
    if (step) {
      return [
        {
          block: 'steps',
          steps: [
            { label: words.checking, state: step === 'checking' ? 'running' : 'done' },
            { label: words.restarting, state: step === 'restarting' ? 'running' : 'to-come' },
          ],
        },
      ];
    }
    if (!failure) return [];
    return [
      {
        block: 'notice',
        tone: 'danger',
        title: words.restoreFailed,
        text: words.unchanged(failure).slice(0, 2_000),
      },
    ];
  }

  async function page({ locale }: SettingsCall): Promise<SettingsPage> {
    rights.requireRead();
    const words = WORDS[locale];
    const list = await backups.list();
    const [latest] = list;
    const { frequency, keep } = backups.schedule();
    const backUp: SettingsAction = {
      id: 'back-up',
      label: words.now,
      ...(backups.running() && { disabled: words.running(null) }),
    };
    const running = backups.running();
    return {
      title: words.title,
      ...((running || backups.restoreState().step) && { refreshAfter: REFRESH_SECONDS }),
      blocks: [
        ...restoreBlocks(locale),
        ...(await notices(list, locale)),
        // The newest backup, its row carrying the one action: a backup now.
        {
          block: 'list',
          id: 'latest',
          title: words.last,
          items: latest
            ? [
                {
                  id: latest.id,
                  title: whenOf(latest.createdAt, locale),
                  description: words.verifiedSize(fileSize(sizeOf(latest), locale)),
                  media: { icon: 'check-circle' },
                  actions: [backUp],
                },
              ]
            : [],
          empty: { title: words.none, text: words.first },
          ...(!latest && { actions: [backUp] }),
        },
        {
          block: 'section',
          title: words.schedule,
          fields: [
            {
              kind: 'choice',
              id: 'frequency',
              label: words.frequency,
              value: frequency,
              options: [
                { value: 'daily', label: words.daily },
                { value: 'weekly', label: words.weekly },
              ],
            },
            {
              kind: 'choice',
              id: 'keep',
              label: words.keep,
              value: keep,
              options: [
                { value: 'week', label: words.week },
                { value: 'month', label: words.month },
                { value: 'year', label: words.year },
              ],
            },
            {
              kind: 'text',
              id: 'location',
              label: words.location,
              hint: words.locationHint,
              value: backups.folder(),
              maxLength: 1_000,
            },
          ],
        },
        ...(list.length
          ? [
              {
                block: 'list' as const,
                id: 'backups',
                title: words.recovery,
                note: words.backupsNote,
                ...itemsFrom(list, 0, locale),
              },
            ]
          : []),
        {
          block: 'section',
          title: words.key,
          note: words.keyHint,
          actions: [
            {
              id: 'server-key',
              label: words.download,
              icon: 'key',
              download: true,
              confirm: { title: words.showKey, text: words.keepKey, label: words.download },
            },
          ],
        },
      ],
    };
  }

  const change = async (update: Parameters<BackupService['change']>[0]) => {
    rights.requireWrite();
    return backups.change(update, myId);
  };

  return {
    entries: (locale: Locale) => {
      const words = WORDS[locale];
      return [
        { label: words.title, page: 'backup' },
        { label: words.location, page: 'backup', field: 'location' },
      ];
    },

    page: {
      page,
      fields: {
        frequency: async ({ value }) =>
          void (await change({ frequency: value as BackupFrequency })),
        keep: async ({ value }) => void (await change({ keep: value as BackupKeep })),
        location: async ({ value, locale }) => {
          if (!(await change({ folder: String(value) }))) {
            throw new FieldError({ location: WORDS[locale].cannotWrite });
          }
        },
      },
      lists: {
        backups: async ({ locale, cursor }) => {
          rights.requireRead();
          return itemsFrom(await backups.list(), Number(cursor) || 0, locale);
        },
      },
    } satisfies SettingsDefinition['pages'][string],

    actions: {
      'back-up': ({ locale }) => {
        rights.requireWrite();
        backups.start(myId);
        return { message: WORDS[locale].started };
      },
      restore: async ({ locale, item = '', files }) => {
        rights.requireWrite();
        const words = WORDS[locale];
        const file = files.key;
        if (file && file.size > KEY_FILE_BYTES) throw new FieldError({ key: words.wrongKey });
        try {
          await backups.restore(item, myId, file && (await file.text()));
        } catch (error) {
          if (!(error instanceof RestoreRefused)) throw error;
          if (error.reason === 'key-needed' || error.reason === 'wrong-key') {
            throw new FieldError({ key: words.wrongKey });
          }
          const message = {
            'no-launcher': words.byHand,
            newer: words.newer,
            'environment-key': words.environmentKey,
          }[error.reason];
          throw new HTTPException(409, { message });
        }
        return { message: words.checking };
      },
      'server-key': {
        password: true,
        run: () => {
          if (!rights.writes) throw forbidden();
          return new Response(`${Buffer.from(serverKey).toString('base64url')}\n`, {
            headers: {
              'content-type': 'application/octet-stream',
              'content-disposition': 'attachment; filename="ismou.key"',
              'cache-control': 'no-store',
            },
          });
        },
      },
    } satisfies SettingsDefinition['actions'],
  };
}
